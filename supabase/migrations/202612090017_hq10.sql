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
