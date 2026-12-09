-- Heni Office, foundation. One person owns this database: the first account that claims it.
-- Every table is readable and writable only by that person, and only after the 2-step check once a
-- factor is enrolled (aal2). Nobody else, signed in or not, can read a row.

create extension if not exists pgcrypto with schema extensions;

create table public.office_owner (
  id boolean primary key default true check (id),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.office_owner enable row level security;
create policy office_owner_self on public.office_owner for select to authenticated
  using (user_id = (select auth.uid()));
grant select on public.office_owner to authenticated;

create function public.is_owner()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.office_owner o where o.user_id = (select auth.uid()))
$$;

-- True when the session passed 2-step, or when no factor is enrolled yet (first sign-in, before setup).
create function public.mfa_ok()
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce((select auth.jwt() ->> 'aal'), '') = 'aal2'
      or not exists (
        select 1 from auth.mfa_factors f
        where f.user_id = (select auth.uid()) and f.status = 'verified'
      )
$$;

create function public.can_use()
returns boolean language sql stable security definer set search_path = ''
as $$ select public.is_owner() and public.mfa_ok() $$;

revoke all on function public.is_owner(), public.mfa_ok(), public.can_use() from public, anon;
grant execute on function public.is_owner(), public.mfa_ok(), public.can_use() to authenticated;

-- The first signed-in person claims the office. After that, nobody else can.
create function public.claim_office()
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  if exists (select 1 from public.office_owner) then
    if public.is_owner() then return; end if;
    raise exception 'office_taken' using errcode = '42501';
  end if;
  insert into public.office_owner (user_id) values ((select auth.uid()));
end
$$;
revoke all on function public.claim_office() from public, anon;
grant execute on function public.claim_office() to authenticated;

create function public.touch_updated_at()
returns trigger language plpgsql set search_path = ''
as $$ begin new.updated_at := now(); return new; end $$;

-- Settings: one row.
create table public.settings (
  id boolean primary key default true check (id),
  base_currency text not null default 'TND' check (base_currency ~ '^[A-Z]{3}$'),
  -- Today's rates to TND, e.g. {"EUR": 3.40, "USD": 3.10}. Entries keep the rate of their own day.
  fx jsonb not null default '{"EUR": 3.4, "USD": 3.1}' check (jsonb_typeof(fx) = 'object'),
  -- Kept aside before "safe to spend": a cushion that's never counted as spendable.
  safe_buffer numeric(14, 3) not null default 300 check (safe_buffer >= 0),
  updated_at timestamptz not null default now()
);
insert into public.settings default values;

-- Contacts: everyone in one place. Clients for invoices start here; Work adds more later.
create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 160),
  company text not null default '' check (char_length(company) <= 160),
  tags text[] not null default '{}' check (cardinality(tags) <= 20),
  role text not null default '' check (char_length(role) <= 120),
  email text not null default '' check (char_length(email) <= 200),
  phone text not null default '' check (char_length(phone) <= 40),
  instagram text not null default '' check (char_length(instagram) <= 80),
  city text not null default '' check (char_length(city) <= 80),
  address text not null default '' check (char_length(address) <= 400),
  tax_id text not null default '' check (char_length(tax_id) <= 60),
  notes text not null default '' check (char_length(notes) <= 8000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index contacts_name on public.contacts (lower(name));
create trigger contacts_touch before update on public.contacts for each row execute function public.touch_updated_at();
create trigger settings_touch before update on public.settings for each row execute function public.touch_updated_at();

-- One rule for every owner table.
create function public.own_table(t regclass)
returns void language plpgsql set search_path = ''
as $$
begin
  execute format('alter table %s enable row level security', t);
  execute format('create policy owner_all on %s for all to authenticated using (public.can_use()) with check (public.can_use())', t);
  execute format('revoke all on %s from public, anon', t);
  execute format('grant select, insert, update, delete on %s to authenticated', t);
end
$$;
revoke all on function public.own_table(regclass) from public, anon, authenticated;

select public.own_table('public.settings');
select public.own_table('public.contacts');
