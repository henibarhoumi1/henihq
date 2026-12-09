-- HQ v2: a 6-digit code and a personal question instead of the authenticator app, trusted devices that
-- stay signed in, Wafacash, icons, tools, the creative library, lists, the wishlist, the business machine,
-- recipes and money-plan settings. Nothing existing is removed.

create extension if not exists pgcrypto with schema extensions;

-- ── The second lock ───────────────────────────────────────────────────────────────────────────────
-- Password (Supabase sign-in) + a 6-digit code + the answer to a personal question. Passing them once
-- trusts this device: it gets a random token kept in its storage and sent with every request. The
-- database refuses every row to a device without a live token, once the code is set.
create table public.office_lock (
  id boolean primary key default true check (id),
  pin_hash text not null,
  question text not null check (char_length(question) between 3 and 200),
  answer_hash text not null,
  failed integer not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.office_lock enable row level security;
revoke all on public.office_lock from public, anon, authenticated;

create table public.trusted_devices (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  label text not null default '' check (char_length(label) <= 120),
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now()
);
alter table public.trusted_devices enable row level security;
revoke all on public.trusted_devices from public, anon, authenticated;

-- "Ecole Ibn Khaldoun" and "école ibn-khaldoun " are the same answer.
create function public.norm_answer(t text) returns text language sql immutable set search_path = ''
as $$ select lower(regexp_replace(translate(coalesce(t, ''), 'éèêëàâäîïôöùûüçÉÈÊËÀÂÄÎÏÔÖÙÛÜÇ', 'eeeeaaaiioouuuceeeeaaaiioouuuc'), '[^a-zA-Z0-9]+', '', 'g')) $$;

create function public.device_token() returns text language sql stable set search_path = ''
as $$ select nullif(coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json ->> 'x-hq-device', '') $$;

create function public.device_ok() returns boolean language sql stable security definer set search_path = ''
as $$
  select not exists (select 1 from public.office_lock)
      or exists (select 1 from public.trusted_devices d
                 where d.token_hash = encode(extensions.digest(coalesce(public.device_token(), '-'), 'sha256'), 'hex'))
$$;

create or replace function public.can_use()
returns boolean language sql stable security definer set search_path = ''
as $$ select public.is_owner() and public.device_ok() $$;

-- What the sign-in screen needs to know: is a code set, which question, is this device trusted, locked out?
create function public.lock_status() returns json language sql stable security definer set search_path = ''
as $$
  select json_build_object(
    'owner', public.is_owner(),
    'set', exists (select 1 from public.office_lock),
    'question', (select question from public.office_lock),
    'trusted', public.device_ok(),
    'locked_until', (select locked_until from public.office_lock where locked_until > now()))
$$;

create function public.new_device(p_label text) returns text language plpgsql security definer set search_path = ''
as $$
declare t text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  insert into public.trusted_devices (token_hash, label) values (encode(extensions.digest(t, 'sha256'), 'hex'), left(coalesce(p_label, ''), 120));
  return t;
end $$;
revoke all on function public.new_device(text) from public, anon, authenticated;

-- First time: set the code and question (owner only). Later: change them from a trusted device.
create function public.set_lock(p_pin text, p_question text, p_answer text, p_label text) returns text
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_owner() then raise exception 'not_owner' using errcode = '42501'; end if;
  if p_pin !~ '^[0-9]{6}$' then raise exception 'pin_format'; end if;
  if char_length(public.norm_answer(p_answer)) < 2 then raise exception 'answer_short'; end if;
  if exists (select 1 from public.office_lock) and not public.device_ok() then raise exception 'not_trusted' using errcode = '42501'; end if;
  insert into public.office_lock (pin_hash, question, answer_hash)
  values (extensions.crypt(p_pin, extensions.gen_salt('bf', 10)), btrim(p_question), extensions.crypt(public.norm_answer(p_answer), extensions.gen_salt('bf', 10)))
  on conflict (id) do update set pin_hash = excluded.pin_hash, question = excluded.question, answer_hash = excluded.answer_hash, failed = 0, locked_until = null, updated_at = now();
  return case when public.device_token() is not null and public.device_ok() and exists (select 1 from public.trusted_devices d where d.token_hash = encode(extensions.digest(public.device_token(), 'sha256'), 'hex'))
              then public.device_token() else public.new_device(p_label) end;
end $$;

-- Trust this device. Five wrong tries lock it for 15 minutes, then longer each time.
create function public.unlock_device(p_pin text, p_answer text, p_label text) returns text
language plpgsql security definer set search_path = ''
as $$
declare l public.office_lock;
begin
  if not public.is_owner() then raise exception 'not_owner' using errcode = '42501'; end if;
  select * into l from public.office_lock for update;
  if not found then return public.new_device(p_label); end if;
  if l.locked_until > now() then raise exception 'locked_until %', l.locked_until; end if;
  if l.pin_hash = extensions.crypt(coalesce(p_pin, ''), l.pin_hash) and l.answer_hash = extensions.crypt(public.norm_answer(p_answer), l.answer_hash) then
    update public.office_lock set failed = 0, locked_until = null;
    return public.new_device(p_label);
  end if;
  update public.office_lock set failed = l.failed + 1,
    locked_until = case when l.failed + 1 >= 5 then now() + make_interval(mins => 15 * (l.failed + 1 - 4)) else null end;
  return null;
end $$;

create function public.my_devices() returns table (id uuid, label text, created_at timestamptz, last_seen timestamptz, current boolean)
language sql stable security definer set search_path = ''
as $$
  select d.id, d.label, d.created_at, d.last_seen, d.token_hash = encode(extensions.digest(coalesce(public.device_token(), '-'), 'sha256'), 'hex')
  from public.trusted_devices d where public.can_use() order by d.last_seen desc
$$;

create function public.forget_device(p_id uuid) returns void language plpgsql security definer set search_path = ''
as $$ begin
  if not public.can_use() then raise exception 'no' using errcode = '42501'; end if;
  delete from public.trusted_devices where id = p_id;
end $$;

-- Marks this device as seen (once a day is plenty).
create function public.device_seen() returns void language sql security definer set search_path = ''
as $$ update public.trusted_devices set last_seen = now()
      where token_hash = encode(extensions.digest(coalesce(public.device_token(), '-'), 'sha256'), 'hex') and last_seen < now() - interval '6 hours' $$;

revoke all on function public.lock_status(), public.set_lock(text, text, text, text), public.unlock_device(text, text, text), public.my_devices(), public.forget_device(uuid), public.device_seen(), public.device_ok() from public, anon;
grant execute on function public.lock_status(), public.set_lock(text, text, text, text), public.unlock_device(text, text, text), public.my_devices(), public.forget_device(uuid), public.device_seen(), public.device_ok() to authenticated;

-- Files: the storage service doesn't pass HQ's device header, so photos and receipts stay owner-only.
drop policy if exists receipts_owner on storage.objects;
drop policy if exists training_owner on storage.objects;
drop policy if exists gallery_owner on storage.objects;
create policy receipts_owner on storage.objects for all to authenticated
  using (bucket_id = 'receipts' and public.is_owner()) with check (bucket_id = 'receipts' and public.is_owner());
create policy training_owner on storage.objects for all to authenticated
  using (bucket_id = 'training' and public.is_owner()) with check (bucket_id = 'training' and public.is_owner());
create policy gallery_owner on storage.objects for all to authenticated
  using (bucket_id = 'gallery' and public.is_owner()) with check (bucket_id = 'gallery' and public.is_owner());

-- ── Money ─────────────────────────────────────────────────────────────────────────────────────────
alter table public.entries drop constraint if exists entries_method_check;
alter table public.entries add constraint entries_method_check
  check (method in ('', 'cash', 'transfer', 'card', 'cheque', 'd17', 'flouci', 'konnect', 'wafacash', 'western_union', 'paypal', 'other'));

-- A small picture for things: an uploaded image shrunk on the device (data URL) or a web address.
alter table public.accounts add column icon text not null default '' check (char_length(icon) <= 150000);
alter table public.recurring add column icon text not null default '' check (char_length(icon) <= 150000);
alter table public.goals add column icon text not null default '' check (char_length(icon) <= 150000);
alter table public.contacts add column icon text not null default '' check (char_length(icon) <= 150000);

-- The money plan: share of income put aside for taxes, months of spending the emergency fund should cover.
alter table public.settings
  add column tax_pct numeric(5, 2) not null default 20 check (tax_pct between 0 and 60),
  add column emergency_months integer not null default 6 check (emergency_months between 1 and 24);

-- ── Tools: quick links ────────────────────────────────────────────────────────────────────────────
create table public.links (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  url text not null check (url ~ '^(https?|mailto|tel):' and char_length(url) <= 2000),
  icon text not null default '' check (char_length(icon) <= 150000),
  position integer not null default 0,
  created_at timestamptz not null default now()
);
select public.own_table('public.links');
insert into public.links (name, url, position) values
  ('Instagram', 'https://www.instagram.com/', 0), ('YouTube', 'https://www.youtube.com/', 1),
  ('Facebook', 'https://www.facebook.com/', 2), ('TikTok', 'https://www.tiktok.com/', 3),
  ('Claude', 'https://claude.ai/', 4), ('ChatGPT', 'https://chatgpt.com/', 5),
  ('Gmail', 'https://mail.google.com/', 6), ('Zoho Mail', 'https://mail.zoho.com/', 7);

-- ── The creative library ──────────────────────────────────────────────────────────────────────────
create table public.library (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'tool' check (kind in ('tool', 'ai', 'plugin', 'pack', 'effect', 'source', 'font', 'sound', 'learn', 'other')),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  url text not null default '' check (char_length(url) <= 2000),
  note text not null default '' check (char_length(note) <= 2000),
  tags text[] not null default '{}' check (cardinality(tags) <= 20),
  price text not null default '' check (char_length(price) <= 60),
  have boolean not null default false,
  favorite boolean not null default false,
  icon text not null default '' check (char_length(icon) <= 150000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger library_touch before update on public.library for each row execute function public.touch_updated_at();
select public.own_table('public.library');
insert into public.library (kind, name, url, note, tags) values
  ('tool', 'DaVinci Resolve', 'https://www.blackmagicdesign.com/products/davinciresolve', 'Edit, colour, Fusion, Fairlight.', '{edit,color}'),
  ('tool', 'Premiere Pro', 'https://www.adobe.com/products/premiere.html', 'Editing.', '{edit}'),
  ('tool', 'After Effects', 'https://www.adobe.com/products/aftereffects.html', 'Motion and compositing.', '{motion}'),
  ('tool', 'Photoshop', 'https://www.adobe.com/products/photoshop.html', '', '{photo}'),
  ('tool', 'Lightroom', 'https://www.adobe.com/products/photoshop-lightroom.html', '', '{photo,color}'),
  ('tool', 'Figma', 'https://www.figma.com/', 'Decks, layouts, storyboards.', '{design}'),
  ('tool', 'CapCut', 'https://www.capcut.com/', 'Fast vertical edits.', '{edit,social}'),
  ('tool', 'Blender', 'https://www.blender.org/', '3D, free.', '{3d}'),
  ('tool', 'Frame.io', 'https://frame.io/', 'Client review.', '{review}'),
  ('ai', 'Runway', 'https://runwayml.com/', 'Video generation and editing tools.', '{video}'),
  ('ai', 'Midjourney', 'https://www.midjourney.com/', 'Images, moodboards.', '{image}'),
  ('ai', 'Kling AI', 'https://klingai.com/', 'Video generation.', '{video}'),
  ('ai', 'Google Flow (Veo)', 'https://labs.google/flow/', 'Video generation.', '{video}'),
  ('ai', 'Krea', 'https://www.krea.ai/', 'Image and video, realtime.', '{image,video}'),
  ('ai', 'Magnific', 'https://magnific.ai/', 'Upscaling.', '{image}'),
  ('ai', 'Topaz Labs', 'https://www.topazlabs.com/', 'Video and photo upscaling, denoise.', '{video,photo}'),
  ('ai', 'ElevenLabs', 'https://elevenlabs.io/', 'Voices, sound effects.', '{audio}'),
  ('ai', 'Suno', 'https://suno.com/', 'Music generation.', '{audio}'),
  ('ai', 'Adobe Firefly', 'https://firefly.adobe.com/', '', '{image,video}'),
  ('plugin', 'Dehancer', 'https://www.dehancer.com/', 'Film emulation for Resolve and Premiere.', '{color}'),
  ('plugin', 'FilmConvert', 'https://www.filmconvert.com/', 'Film stocks and grain.', '{color}'),
  ('plugin', 'Boris FX Sapphire', 'https://borisfx.com/products/sapphire/', 'Effects and transitions.', '{effects}'),
  ('plugin', 'Maxon Red Giant', 'https://www.maxon.net/en/red-giant', 'Universe, Magic Bullet, Trapcode.', '{effects,color}'),
  ('plugin', 'Twixtor', 'https://revisionfx.com/products/twixtor/', 'Slow motion.', '{speed}'),
  ('source', 'Artlist', 'https://artlist.io/', 'Music, SFX, footage.', '{music,footage}'),
  ('source', 'Musicbed', 'https://www.musicbed.com/', 'Music licensing.', '{music}'),
  ('source', 'Epidemic Sound', 'https://www.epidemicsound.com/', 'Music and SFX.', '{music}'),
  ('source', 'Envato', 'https://elements.envato.com/', 'Templates, footage, music.', '{templates}'),
  ('source', 'ShotDeck', 'https://shotdeck.com/', 'Film stills reference.', '{reference}'),
  ('source', 'FilmGrab', 'https://film-grab.com/', 'Film stills reference.', '{reference}'),
  ('source', 'Are.na', 'https://www.are.na/', 'Moodboards.', '{reference}'),
  ('source', 'Cosmos', 'https://www.cosmos.so/', 'Moodboards.', '{reference}'),
  ('source', 'Unsplash', 'https://unsplash.com/', 'Free photos.', '{photo}'),
  ('source', 'Pexels', 'https://www.pexels.com/', 'Free photos and footage.', '{footage}');

-- ── Lists: films, series, songs, albums ──────────────────────────────────────────────────────────
create table public.media (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('movie', 'series', 'song', 'album', 'book')),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  by text not null default '' check (char_length(by) <= 200),
  year integer check (year between 1850 and 2200),
  status text not null default 'want' check (status in ('want', 'doing', 'done')),
  rating integer check (rating between 1 and 5),
  url text not null default '' check (char_length(url) <= 2000),
  note text not null default '' check (char_length(note) <= 2000),
  icon text not null default '' check (char_length(icon) <= 150000),
  done_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger media_touch before update on public.media for each row execute function public.touch_updated_at();
select public.own_table('public.media');

-- ── Wishlist ──────────────────────────────────────────────────────────────────────────────────────
create table public.wishes (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  price numeric(14, 3) check (price is null or price >= 0),
  currency text not null default 'TND' check (currency ~ '^[A-Z]{3}$'),
  url text not null default '' check (char_length(url) <= 2000),
  category text not null default '' check (char_length(category) <= 60),
  priority integer not null default 2 check (priority between 1 and 3),
  status text not null default 'want' check (status in ('want', 'saving', 'bought', 'dropped')),
  note text not null default '' check (char_length(note) <= 2000),
  icon text not null default '' check (char_length(icon) <= 150000),
  goal_id uuid references public.goals(id) on delete set null,
  bought_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger wishes_touch before update on public.wishes for each row execute function public.touch_updated_at();
select public.own_table('public.wishes');

-- ── The business machine ──────────────────────────────────────────────────────────────────────────
-- An idea taken to a real business overview: answers to the questions that matter, costs, the revenue
-- model and production numbers, and the steps to launch.
create table public.ventures (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  pitch text not null default '' check (char_length(pitch) <= 500),
  stage text not null default 'idea' check (stage in ('idea', 'validating', 'planning', 'launching', 'running', 'parked', 'dropped')),
  answers jsonb not null default '{}' check (jsonb_typeof(answers) = 'object'),
  costs jsonb not null default '[]' check (jsonb_typeof(costs) = 'array' and jsonb_array_length(costs) <= 200),
  model jsonb not null default '{}' check (jsonb_typeof(model) = 'object'),
  steps jsonb not null default '[]' check (jsonb_typeof(steps) = 'array' and jsonb_array_length(steps) <= 200),
  icon text not null default '' check (char_length(icon) <= 150000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger ventures_touch before update on public.ventures for each row execute function public.touch_updated_at();
select public.own_table('public.ventures');

-- ── Recipes ───────────────────────────────────────────────────────────────────────────────────────
-- A recipe is a food built from ingredients, plus the way you make it.
alter table public.foods
  add column steps text not null default '' check (char_length(steps) <= 8000),
  add column photo text not null default '' check (char_length(photo) <= 300000),
  add column makes integer check (makes between 1 and 100),
  add column minutes integer check (minutes between 0 and 2000);
