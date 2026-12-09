-- A tiny stand-in for Supabase's own schemas, to test the migrations on plain Postgres.
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
create schema auth; create schema storage; create schema extensions;
grant usage on schema auth, storage, extensions, public to anon, authenticated;
create table auth.users (id uuid primary key);
create table auth.mfa_factors (id uuid primary key default gen_random_uuid(), user_id uuid, status text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create table storage.buckets (id text primary key, name text, public boolean);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
-- pgvector stand-in: vectors as float8[], cosine distance as the <=> operator.
create function extensions.cosine_distance(a float8[], b float8[]) returns float8 language sql immutable as $$
  select 1 - sum(x * y) / (sqrt(sum(x * x)) * sqrt(sum(y * y))) from unnest(a, b) as t(x, y)
$$;
create operator extensions.<=> (leftarg = float8[], rightarg = float8[], function = extensions.cosine_distance);
