-- Studio: pages (clean documents), whiteboards, productions from pre-production to delivery, and the
-- photo gallery. Pages and boards can be shared by a long random link: view only, or (boards) edit.

create table public.pages (
  id uuid primary key default gen_random_uuid(),
  title text not null default '' check (char_length(title) <= 200),
  -- [{"id","type":"h1|h2|h3|text|todo|bullet|number|quote|callout|divider|image|code","text","checked","url"}]
  blocks jsonb not null default '[]' check (jsonb_typeof(blocks) = 'array' and jsonb_array_length(blocks) <= 3000 and pg_column_size(blocks) <= 2000000),
  template text not null default '' check (char_length(template) <= 40),
  pinned boolean not null default false,
  share_token text unique,
  share_mode text not null default 'off' check (share_mode in ('off', 'view')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index pages_recent on public.pages (updated_at desc);
create trigger pages_touch before update on public.pages for each row execute function public.touch_updated_at();

create table public.whiteboards (
  id uuid primary key default gen_random_uuid(),
  title text not null default 'Untitled board' check (char_length(btrim(title)) between 1 and 120),
  elements jsonb not null default '[]' check (jsonb_typeof(elements) = 'array' and pg_column_size(elements) <= 4000000),
  -- Excalidraw images, inline: {"fileId": {"id","dataURL","mimeType","created"}}
  files jsonb not null default '{}' check (jsonb_typeof(files) = 'object' and pg_column_size(files) <= 8000000),
  rev bigint not null default 1,
  share_token text unique,
  share_mode text not null default 'off' check (share_mode in ('off', 'view', 'edit')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger whiteboards_touch before update on public.whiteboards for each row execute function public.touch_updated_at();

create table public.productions (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 160),
  kind text not null default 'video' check (kind in ('reel', 'video', 'photoshoot', 'campaign', 'film')),
  phase text not null default 'idea' check (phase in ('idea', 'pre', 'prod', 'post', 'delivered')),
  contact_id uuid references public.contacts(id) on delete set null,
  hat text not null default 'freelance' check (hat in ('personal', 'freelance', 'gecko', 'agency')),
  shoot_on date,
  shoot_end date,
  deliver_on date,
  location text not null default '' check (char_length(location) <= 300),
  call_time text not null default '' check (char_length(call_time) <= 20),
  fee numeric(14, 3) check (fee is null or fee >= 0),
  budget numeric(14, 3) check (budget is null or budget >= 0),
  currency text not null default 'TND' check (currency ~ '^[A-Z]{3}$'),
  brief text not null default '' check (char_length(brief) <= 20000),
  -- [{"phase":"pre|prod|post","text","done"}]
  checklist jsonb not null default '[]' check (jsonb_typeof(checklist) = 'array' and jsonb_array_length(checklist) <= 300),
  -- [{"text","done","scene"}]
  shots jsonb not null default '[]' check (jsonb_typeof(shots) = 'array' and jsonb_array_length(shots) <= 500),
  -- [{"contact_id","name","role","rate","days","phone"}]
  crew jsonb not null default '[]' check (jsonb_typeof(crew) = 'array' and jsonb_array_length(crew) <= 100),
  -- [{"text","done"}]
  gear jsonb not null default '[]' check (jsonb_typeof(gear) = 'array' and jsonb_array_length(gear) <= 300),
  -- [{"time","text"}]
  schedule jsonb not null default '[]' check (jsonb_typeof(schedule) = 'array' and jsonb_array_length(schedule) <= 100),
  page_id uuid references public.pages(id) on delete set null,
  board_id uuid references public.whiteboards(id) on delete set null,
  notes text not null default '' check (char_length(notes) <= 8000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index productions_when on public.productions (coalesce(shoot_on, deliver_on));
create trigger productions_touch before update on public.productions for each row execute function public.touch_updated_at();

create table public.photos (
  id uuid primary key default gen_random_uuid(),
  path text not null check (char_length(path) <= 300),
  thumb text not null default '' check (char_length(thumb) <= 300),
  width integer, height integer,
  taken_at timestamptz,
  camera text not null default '' check (char_length(camera) <= 120),
  lens text not null default '' check (char_length(lens) <= 120),
  settings text not null default '' check (char_length(settings) <= 120),
  album text not null default '' check (char_length(album) <= 80),
  tags text[] not null default '{}' check (cardinality(tags) <= 20),
  fav boolean not null default false,
  note text not null default '' check (char_length(note) <= 2000),
  created_at timestamptz not null default now()
);
create index photos_recent on public.photos (coalesce(taken_at, created_at) desc);

select public.own_table('public.pages');
select public.own_table('public.whiteboards');
select public.own_table('public.productions');
select public.own_table('public.photos');

insert into storage.buckets (id, name, public) values ('gallery', 'gallery', false) on conflict do nothing;
create policy gallery_owner on storage.objects for all to authenticated
  using (bucket_id = 'gallery' and public.can_use())
  with check (bucket_id = 'gallery' and public.can_use());

-- Sharing. A token is 32 random bytes; anyone holding one sees that page or board, nothing else.
create function public.share_link(p_kind text, p_id uuid, p_mode text) returns text
language plpgsql security invoker set search_path = ''
as $$
declare t text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  if p_kind = 'page' then
    if p_mode not in ('off', 'view') then raise exception 'bad_mode'; end if;
    update public.pages set share_mode = p_mode, share_token = case when p_mode = 'off' then null else coalesce(share_token, t) end
      where id = p_id returning share_token into t;
  elsif p_kind = 'board' then
    if p_mode not in ('off', 'view', 'edit') then raise exception 'bad_mode'; end if;
    update public.whiteboards set share_mode = p_mode, share_token = case when p_mode = 'off' then null else coalesce(share_token, t) end
      where id = p_id returning share_token into t;
  else raise exception 'bad_kind';
  end if;
  return t;
end
$$;

create function public.get_shared_page(p_token text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('title', p.title, 'blocks', p.blocks, 'updated_at', p.updated_at)
  from public.pages p where char_length(p_token) = 48 and p.share_token = p_token and p.share_mode = 'view'
$$;

create function public.get_shared_board(p_token text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('title', w.title, 'elements', w.elements, 'files', w.files, 'rev', w.rev, 'mode', w.share_mode)
  from public.whiteboards w where char_length(p_token) = 48 and w.share_token = p_token and w.share_mode in ('view', 'edit')
$$;

-- A guest with an edit link saves the board. The app merges element by element (newest version wins)
-- before sending, so two people drawing at once don't erase each other.
create function public.save_shared_board(p_token text, p_elements jsonb, p_files jsonb) returns bigint
language plpgsql security definer set search_path = ''
as $$
declare r bigint;
begin
  if jsonb_typeof(p_elements) <> 'array' or jsonb_typeof(p_files) <> 'object' then raise exception 'bad_board'; end if;
  update public.whiteboards set elements = p_elements, files = p_files, rev = rev + 1
    where char_length(p_token) = 48 and share_token = p_token and share_mode = 'edit'
    returning rev into r;
  if r is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  return r;
end
$$;

revoke all on function public.share_link(text, uuid, text) from public, anon;
grant execute on function public.share_link(text, uuid, text) to authenticated;
revoke all on function public.get_shared_page(text), public.get_shared_board(text), public.save_shared_board(text, jsonb, jsonb) from public;
grant execute on function public.get_shared_page(text), public.get_shared_board(text), public.save_shared_board(text, jsonb, jsonb) to anon, authenticated;

-- The owner saves too: bump rev so other open screens know to merge.
create function public.whiteboards_rev() returns trigger language plpgsql set search_path = ''
as $$ begin
  if new.elements is distinct from old.elements or new.files is distinct from old.files then
    if new.rev = old.rev then new.rev := old.rev + 1; end if;
  end if;
  return new;
end $$;
create trigger whiteboards_rev before update on public.whiteboards for each row execute function public.whiteboards_rev();
