-- HQ 10: menu choices, the problems list, section use counts, safer shared links, missing indexes.

-- Menu and display choices (for example whether the optional Work section shows).
alter table public.settings add column if not exists ui jsonb not null default '{}' check (jsonb_typeof(ui) = 'object');

-- Problems: anything that failed in the app lands here (not swallowed), shown in Settings → Problems.
create table public.problems (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  place text not null default '' check (char_length(place) <= 120),
  message text not null check (char_length(message) <= 1000),
  device text not null default '' check (char_length(device) <= 120),
  seen boolean not null default false
);
create index problems_at on public.problems (at desc);
select public.own_table('public.problems');
-- Keep it short: nothing older than 60 days.
create function public.problems_trim() returns trigger language plpgsql set search_path = '' as $$
begin
  delete from public.problems where at < now() - interval '60 days';
  return null;
end $$;
create trigger problems_trim after insert on public.problems for each statement execute function public.problems_trim();

-- How often each section is opened, per day: Settings shows which ones you actually use.
create table public.section_use (
  day date not null default (now() at time zone 'Africa/Tunis')::date,
  section text not null check (section ~ '^[a-z]{2,20}$'),
  opens integer not null default 1 check (opens > 0),
  primary key (day, section)
);
select public.own_table('public.section_use');
create function public.note_use(p_section text) returns void language sql security invoker set search_path = '' as $$
  insert into public.section_use (section) values (p_section)
  on conflict (day, section) do update set opens = public.section_use.opens + 1;
$$;
revoke all on function public.note_use(text) from public, anon;
grant execute on function public.note_use(text) to authenticated;

-- Shared links expire (30 days unless you choose otherwise), and can still be turned off at any time.
alter table public.pages add column if not exists share_until timestamptz;
alter table public.whiteboards add column if not exists share_until timestamptz;
update public.pages set share_until = now() + interval '30 days' where share_mode <> 'off' and share_until is null;
update public.whiteboards set share_until = now() + interval '30 days' where share_mode <> 'off' and share_until is null;

create function public.share_link(p_kind text, p_id uuid, p_mode text, p_days int) returns text
language plpgsql security invoker set search_path = ''
as $$
declare
  t text := encode(extensions.gen_random_bytes(24), 'hex');
  u timestamptz := case when p_days is null or p_days <= 0 then null else now() + make_interval(days => least(p_days, 365)) end;
begin
  if p_kind = 'page' then
    if p_mode not in ('off', 'view') then raise exception 'bad_mode'; end if;
    update public.pages set share_mode = p_mode, share_until = case when p_mode = 'off' then null else u end,
      share_token = case when p_mode = 'off' then null else coalesce(share_token, t) end
      where id = p_id returning share_token into t;
  elsif p_kind = 'board' then
    if p_mode not in ('off', 'view', 'edit') then raise exception 'bad_mode'; end if;
    update public.whiteboards set share_mode = p_mode, share_until = case when p_mode = 'off' then null else u end,
      share_token = case when p_mode = 'off' then null else coalesce(share_token, t) end
      where id = p_id returning share_token into t;
  else raise exception 'bad_kind';
  end if;
  return t;
end
$$;
revoke all on function public.share_link(text, uuid, text, int) from public, anon;
grant execute on function public.share_link(text, uuid, text, int) to authenticated;

-- Opening a shared link is limited: 120 tries a minute from everyone together, so guessing is pointless.
create table public.link_hits (minute timestamptz primary key, n integer not null default 1);
alter table public.link_hits enable row level security;
revoke all on public.link_hits from public, anon, authenticated;
create function public.link_hit() returns void language plpgsql security definer set search_path = '' as $$
declare m timestamptz := date_trunc('minute', now()); c int;
begin
  insert into public.link_hits (minute) values (m) on conflict (minute) do update set n = public.link_hits.n + 1 returning n into c;
  delete from public.link_hits where minute < m - interval '10 minutes';
  if c > 120 then raise exception 'slow_down' using errcode = '54000'; end if;
end $$;
revoke all on function public.link_hit() from public, anon, authenticated;

create or replace function public.get_shared_page(p_token text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  perform public.link_hit();
  return (select jsonb_build_object('title', p.title, 'blocks', p.blocks, 'updated_at', p.updated_at)
    from public.pages p where char_length(p_token) = 48 and p.share_token = p_token and p.share_mode = 'view'
      and (p.share_until is null or p.share_until > now()));
end $$;

create or replace function public.get_shared_board(p_token text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  perform public.link_hit();
  return (select jsonb_build_object('title', w.title, 'elements', w.elements, 'files', w.files, 'rev', w.rev, 'mode', w.share_mode)
    from public.whiteboards w where char_length(p_token) = 48 and w.share_token = p_token and w.share_mode in ('view', 'edit')
      and (w.share_until is null or w.share_until > now()));
end $$;

create or replace function public.save_shared_board(p_token text, p_elements jsonb, p_files jsonb) returns bigint
language plpgsql security definer set search_path = ''
as $$
declare r bigint;
begin
  perform public.link_hit();
  if jsonb_typeof(p_elements) <> 'array' or jsonb_typeof(p_files) <> 'object' then raise exception 'bad_board'; end if;
  update public.whiteboards set elements = p_elements, files = p_files, rev = rev + 1
    where char_length(p_token) = 48 and share_token = p_token and share_mode = 'edit'
      and (share_until is null or share_until > now())
    returning rev into r;
  if r is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  return r;
end
$$;

create or replace function public.get_public_invoice(p_token text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  perform public.link_hit();
  return (select jsonb_build_object(
    'kind', i.kind, 'number', i.number, 'status', i.status, 'client', i.client, 'lang', i.lang,
    'currency', i.currency, 'title', i.title, 'issued_on', i.issued_on, 'due_on', i.due_on,
    'lines', i.lines, 'taxes', i.taxes, 'subtotal', i.subtotal, 'total', i.total, 'notes', i.notes,
    'paid_on', i.paid_on,
    'seller', jsonb_build_object('legal_name', s.legal_name, 'trade_line', s.trade_line, 'address', s.address,
      'tax_id', s.tax_id, 'email', s.email, 'phone', s.phone, 'bank_name', s.bank_name, 'rib', s.rib,
      'iban', s.iban, 'bic', s.bic, 'footer', s.footer))
  from public.invoices i cross join public.invoice_settings s
  where char_length(p_token) = 48 and i.public_token = p_token and i.status in ('sent', 'accepted', 'paid'));
end $$;

-- Alerts for your phone: a new device was trusted, or HQ locked itself after wrong codes.
create table public.alerts (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  title text not null,
  body text not null default '',
  sent_at timestamptz
);
alter table public.alerts enable row level security;
revoke all on public.alerts from public, anon, authenticated;

create or replace function public.unlock_device(p_pin text, p_answer text, p_label text) returns text
language plpgsql security definer set search_path = ''
as $$
declare l public.office_lock;
begin
  if not public.is_owner() then raise exception 'not_owner' using errcode = '42501'; end if;
  select * into l from public.office_lock where id for update;
  if not found then return public.new_device(p_label); end if;
  if l.locked_until > now() then raise exception 'locked_until %', l.locked_until; end if;
  if l.pin_hash = extensions.crypt(coalesce(p_pin, ''), l.pin_hash) and l.answer_hash = extensions.crypt(public.norm_answer(p_answer), l.answer_hash) then
    update public.office_lock set failed = 0, locked_until = null where id;
    insert into public.alerts (title, body) values ('New device trusted', coalesce(nullif(p_label, ''), 'A device') || ' can now open HQ. Not you? Settings → Trusted devices → Forget.');
    return public.new_device(p_label);
  end if;
  update public.office_lock set failed = l.failed + 1,
    locked_until = case when l.failed + 1 >= 5 then now() + make_interval(mins => 15 * (l.failed + 1 - 4)) else null end
  where id;
  if l.failed + 1 >= 5 then
    insert into public.alerts (title, body) values ('HQ locked itself', (l.failed + 1) || ' wrong codes in a row on ' || coalesce(nullif(p_label, ''), 'a device') || '. It opens again in ' || (15 * (l.failed + 1 - 4)) || ' minutes.');
  end if;
  return null;
end $$;

create function public.take_alerts() returns table (title text, body text)
language sql security definer set search_path = ''
as $$
  update public.alerts set sent_at = now() where sent_at is null and at > now() - interval '1 day' returning title, body
$$;
revoke all on function public.take_alerts() from public, anon, authenticated;

-- Quiet hours: reminders that fall inside them wait until the quiet ends (settings.notify.quiet = {from, to}).
create or replace function public.take_due_reminders() returns table (id uuid, title text, kind text, day date, at time, note text)
language plpgsql security definer set search_path = ''
as $$
declare
  q jsonb := (select notify -> 'quiet' from public.settings limit 1);
  h int := extract(hour from now() at time zone 'Africa/Tunis');
  qf int := (q ->> 'from')::int;
  qt int := (q ->> 'to')::int;
begin
  if qf is not null and qt is not null and qf <> qt and (case when qf < qt then h >= qf and h < qt else h >= qf or h < qt end) then
    return;
  end if;
  return query
  update public.tasks t set notified_at = now()
  where not t.done and t.remind is not null and t.day is not null and t.notified_at is null
    and ((t.day + coalesce(t.at, time '09:00')) - make_interval(mins => t.remind)) at time zone 'Africa/Tunis' <= now()
    and ((t.day + coalesce(t.at, time '09:00'))) at time zone 'Africa/Tunis' > now() - interval '12 hours'
  returning t.id, t.title, t.kind, t.day, t.at, t.note;
end $$;
revoke all on function public.take_due_reminders() from public, anon, authenticated;

-- Indexes for every link between tables (Supabase's performance check listed these).
create index if not exists budgets_category on public.budgets (category_id);
create index if not exists entries_category on public.entries (category_id);
create index if not exists entries_contact on public.entries (contact_id);
create index if not exists entries_invoice on public.entries (invoice_id);
create index if not exists entries_recurring on public.entries (recurring_id);
create index if not exists entries_to_account on public.entries (to_account_id);
create index if not exists food_log_food on public.food_log (food_id);
create index if not exists invoices_contact on public.invoices (contact_id);
create index if not exists invoices_from_quote on public.invoices (from_quote_id);
create index if not exists invoices_paid_entry on public.invoices (paid_entry_id);
create index if not exists leads_contact on public.leads (contact_id);
create index if not exists note_links_b on public.note_links (b);
create index if not exists productions_board on public.productions (board_id);
create index if not exists productions_contact on public.productions (contact_id);
create index if not exists productions_page on public.productions (page_id);
create index if not exists recurring_account on public.recurring (account_id);
create index if not exists recurring_category on public.recurring (category_id);
create index if not exists sessions_workout on public.sessions (workout_id);
create index if not exists wishes_goal on public.wishes (goal_id);

-- The old authenticator check is no longer used by anything (the device lock replaced it): closed.
revoke execute on function public.mfa_ok() from authenticated;
