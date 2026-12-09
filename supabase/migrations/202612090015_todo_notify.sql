-- To-do list and calendar (tasks and meetings), and phone notifications: the push subscriptions of your
-- devices, and a record of what was already sent so nothing arrives twice.

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 300),
  note text not null default '' check (char_length(note) <= 4000),
  kind text not null default 'task' check (kind in ('task', 'event')),
  day date,                       -- null: someday
  at time,                        -- null: any time that day
  minutes integer check (minutes between 5 and 1440),
  remind integer check (remind between 0 and 10080), -- minutes before; null: no reminder
  repeat text not null default '' check (repeat in ('', 'day', 'week', 'month')),
  star boolean not null default false,
  done boolean not null default false,
  done_at timestamptz,
  notified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index tasks_day on public.tasks (day) where not done;
create trigger tasks_touch before update on public.tasks for each row execute function public.touch_updated_at();
select public.own_table('public.tasks');

-- Changing the time or reminder of a task makes it remind again.
create function public.tasks_rearm() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.day is distinct from old.day or new.at is distinct from old.at or new.remind is distinct from old.remind or (old.done and not new.done) then
    new.notified_at := null;
  end if;
  return new;
end $$;
create trigger tasks_rearm before update on public.tasks for each row execute function public.tasks_rearm();

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null unique check (endpoint ~ '^https://'),
  p256dh text not null,
  auth text not null,
  label text not null default '' check (char_length(label) <= 120),
  created_at timestamptz not null default now()
);
select public.own_table('public.push_subscriptions');

create table public.notify_log (
  key text primary key,
  sent_at timestamptz not null default now()
);
alter table public.notify_log enable row level security;
revoke all on public.notify_log from public, anon, authenticated;

alter table public.settings
  add column notify jsonb not null default '{"tasks": true, "money": true, "hour": 9}' check (jsonb_typeof(notify) = 'object');

-- Reminders that are due now (Tunis time), marked as sent in the same step. For the sending function only.
create function public.take_due_reminders() returns table (id uuid, title text, kind text, day date, at time, note text)
language sql security definer set search_path = ''
as $$
  update public.tasks t set notified_at = now()
  where not t.done and t.remind is not null and t.day is not null and t.notified_at is null
    and ((t.day + coalesce(t.at, time '09:00')) - make_interval(mins => t.remind)) at time zone 'Africa/Tunis' <= now()
    and ((t.day + coalesce(t.at, time '09:00'))) at time zone 'Africa/Tunis' > now() - interval '12 hours'
  returning t.id, t.title, t.kind, t.day, t.at, t.note
$$;

-- The morning money note: what to pay and receive today and tomorrow, and what's late. Once a day.
create function public.take_money_digest() returns json
language plpgsql security definer set search_path = ''
as $$
declare d date := (now() at time zone 'Africa/Tunis')::date; k text := 'money:' || d; h int := coalesce(((select notify from public.settings limit 1) ->> 'hour')::int, 9); r json;
begin
  if extract(hour from now() at time zone 'Africa/Tunis') < h then return null; end if;
  if coalesce(((select notify from public.settings limit 1) ->> 'money')::boolean, true) = false then return null; end if;
  if exists (select 1 from public.notify_log where key = k) then return null; end if;
  insert into public.notify_log (key) values (k);
  select json_build_object(
    'pay', coalesce((select json_agg(json_build_object('title', title, 'amount', amount, 'currency', currency, 'due', due_on) order by due_on) from public.entries where status = 'planned' and kind = 'out' and due_on between d and d + 1), '[]'),
    'get', coalesce((select json_agg(json_build_object('title', title, 'amount', amount, 'currency', currency, 'due', due_on) order by due_on) from public.entries where status = 'planned' and kind = 'in' and due_on between d and d + 1), '[]'),
    'late', (select count(*) from public.entries where status = 'planned' and kind = 'in' and due_on < d),
    'today_tasks', (select count(*) from public.tasks where not done and day = d)
  ) into r;
  return r;
end $$;

revoke all on function public.take_due_reminders(), public.take_money_digest() from public, anon, authenticated;

-- Keys for sending notifications. Row-level security on with no policies and no grants: only the server reads it.
create table if not exists public.notify_keys (id int primary key default 1 check (id = 1), vapid_public text not null, vapid_private text not null, cron_key text not null);
alter table public.notify_keys enable row level security;
revoke all on public.notify_keys from public, anon, authenticated;
