-- Mind: notes of every kind (ideas, thoughts, decisions, dreams, goals, journal), the links between them,
-- and daily check-ins. Each note gets an embedding (a meaning fingerprint, made inside Supabase by the
-- built-in gte-small model) so notes written months apart can be suggested as related.

create extension if not exists vector with schema extensions;

create table public.notes (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'idea' check (kind in ('idea', 'thought', 'decision', 'dream', 'goal', 'journal')),
  title text not null default '' check (char_length(title) <= 200),
  body text not null default '' check (char_length(body) <= 20000),
  tags text[] not null default '{}' check (cardinality(tags) <= 20),
  -- Contacts this note is about.
  people uuid[] not null default '{}' check (cardinality(people) <= 20),
  pinned boolean not null default false,
  -- Goals: active, done, dropped. Decisions: open, reviewed.
  status text not null default '' check (status in ('', 'active', 'done', 'dropped', 'open', 'reviewed')),
  review_on date,
  outcome text not null default '' check (char_length(outcome) <= 4000),
  grade smallint check (grade between 1 and 5),
  embedding extensions.vector(384),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (char_length(btrim(title)) > 0 or char_length(btrim(body)) > 0)
);
create index notes_recent on public.notes (created_at desc);
create index notes_text on public.notes using gin (to_tsvector('simple', title || ' ' || body));
create trigger notes_touch before update on public.notes for each row execute function public.touch_updated_at();

-- A note's text changed: its old fingerprint no longer fits.
create function public.notes_reembed() returns trigger language plpgsql set search_path = ''
as $$ begin
  if new.title is distinct from old.title or new.body is distinct from old.body or new.tags is distinct from old.tags then
    new.embedding := null;
  end if;
  return new;
end $$;
create trigger notes_reembed before update on public.notes for each row execute function public.notes_reembed();

-- Links you made ('linked') and suggestions you turned down ('dismissed'). Stored once per pair, a < b.
create table public.note_links (
  a uuid not null references public.notes(id) on delete cascade,
  b uuid not null references public.notes(id) on delete cascade,
  state text not null default 'linked' check (state in ('linked', 'dismissed')),
  created_at timestamptz not null default now(),
  primary key (a, b),
  check (a < b)
);

create table public.checkins (
  day date primary key,
  mood smallint check (mood between 1 and 5),
  energy smallint check (energy between 1 and 5),
  anxiety smallint check (anxiety between 1 and 5),
  sleep numeric(3, 1) check (sleep between 0 and 24),
  -- {"s": 2, "water": 6}: counts for the habits listed in settings.habits.
  habits jsonb not null default '{}' check (jsonb_typeof(habits) = 'object'),
  note text not null default '' check (char_length(note) <= 4000),
  updated_at timestamptz not null default now()
);
create trigger checkins_touch before update on public.checkins for each row execute function public.touch_updated_at();

alter table public.settings add column habits jsonb not null default
  '[{"key": "s", "name": "S", "unit": ""}, {"key": "water", "name": "Water", "unit": "glasses"}, {"key": "screens", "name": "Screens after midnight", "unit": ""}]'
  check (jsonb_typeof(habits) = 'array');

select public.own_table('public.notes');
select public.own_table('public.note_links');
select public.own_table('public.checkins');

create function public.link_note(p_a uuid, p_b uuid, p_state text) returns void
language sql security invoker set search_path = ''
as $$
  insert into public.note_links (a, b, state) values (least(p_a, p_b), greatest(p_a, p_b), p_state)
  on conflict (a, b) do update set state = excluded.state, created_at = now()
$$;
create function public.unlink_note(p_a uuid, p_b uuid) returns void
language sql security invoker set search_path = ''
as $$ delete from public.note_links where a = least(p_a, p_b) and b = greatest(p_a, p_b) $$;

-- Notes that might belong with this one, with a plain reason. Meaning first, then shared tags and people.
create function public.link_suggestions(p_note uuid, p_limit integer default 3)
returns table (id uuid, title text, kind text, created_at timestamptz, score real, reason text)
language sql stable security invoker set search_path = ''
as $$
  with me as (select * from public.notes where notes.id = p_note),
  scored as (
    select n.id, n.title, n.body, n.kind, n.created_at,
      case when n.embedding is not null and me.embedding is not null
        then 1 - (n.embedding operator(extensions.<=>) me.embedding) end as sim,
      (select count(*) from unnest(n.tags) t where t = any (me.tags)) as tags_shared,
      (select count(*) from unnest(n.people) p where p = any (me.people)) as people_shared,
      abs(extract(epoch from n.created_at - me.created_at)) / 86400 as days_apart
    from public.notes n, me
    where n.id <> me.id and public.can_use()
      and not exists (select 1 from public.note_links l where l.a = least(n.id, me.id) and l.b = greatest(n.id, me.id))
  )
  select s.id, coalesce(nullif(s.title, ''), left(s.body, 80)), s.kind, s.created_at,
    (greatest(coalesce(s.sim, 0) - 0.78, 0) * 4 + least(s.tags_shared, 3) * 0.2 + least(s.people_shared, 2) * 0.3)::real as score,
    concat_ws(' · ',
      case when s.sim >= 0.83 then 'close in meaning' end,
      case when s.tags_shared > 0 then 'same tags' end,
      case when s.people_shared > 0 then 'same people' end,
      case when s.days_apart >= 60 then round(s.days_apart / 30) || ' months apart' end)
  from scored s
  where coalesce(s.sim, 0) >= 0.83 or s.tags_shared > 0 or s.people_shared > 0
  order by 5 desc
  limit greatest(1, least(p_limit, 10))
$$;

-- Today's collision: two notes written at least two months apart that sit close in meaning but were never
-- linked. Same pair all day, a new one tomorrow.
create function public.collision(p_day date default current_date)
returns table (a uuid, b uuid, sim real)
language sql stable security invoker set search_path = ''
as $$
  with pool as (
    select n.id, n.embedding, n.created_at from public.notes n
    where n.embedding is not null and public.can_use() and n.kind <> 'journal'
    order by md5(n.id::text || p_day::text) limit 80
  )
  select x.id, y.id, (1 - (x.embedding operator(extensions.<=>) y.embedding))::real
  from pool x join public.notes y on y.id > x.id and y.embedding is not null and y.kind <> 'journal'
  where abs(extract(epoch from x.created_at - y.created_at)) > 60 * 86400
    and 1 - (x.embedding operator(extensions.<=>) y.embedding) between 0.80 and 0.96
    and not exists (select 1 from public.note_links l where l.a = least(x.id, y.id) and l.b = greatest(x.id, y.id))
  order by md5(x.id::text || y.id::text || p_day::text)
  limit 1
$$;

revoke all on function public.link_note(uuid, uuid, text), public.unlink_note(uuid, uuid),
  public.link_suggestions(uuid, integer), public.collision(date) from public, anon;
grant execute on function public.link_note(uuid, uuid, text), public.unlink_note(uuid, uuid),
  public.link_suggestions(uuid, integer), public.collision(date) to authenticated;
