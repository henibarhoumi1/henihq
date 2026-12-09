-- Money: accounts, every amount in or out, budgets, the monthly split, goals, recurring bills.
-- Amounts are numeric with 3 decimals (millimes). Each entry keeps its currency and that day's rate to TND.

create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  detail text not null default '' check (char_length(detail) <= 120),
  kind text not null default 'bank' check (kind in ('bank', 'cash', 'wallet', 'foreign', 'savings')),
  currency text not null default 'TND' check (currency ~ '^[A-Z]{3}$'),
  opening_balance numeric(14, 3) not null default 0,
  archived boolean not null default false,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger accounts_touch before update on public.accounts for each row execute function public.touch_updated_at();

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  kind text not null check (kind in ('in', 'out')),
  position integer not null default 0,
  unique (kind, name)
);

insert into public.categories (name, kind, position) values
  ('Client work', 'in', 0), ('Gecko', 'in', 1), ('Agency work', 'in', 2), ('Other income', 'in', 3),
  ('Rent & bills', 'out', 0), ('Food', 'out', 1), ('Gear', 'out', 2), ('Software', 'out', 3),
  ('Crew & freelancers', 'out', 4), ('Transport', 'out', 5), ('Gym & health', 'out', 6),
  ('Going out', 'out', 7), ('Travel', 'out', 8), ('Family & gifts', 'out', 9), ('Taxes & fees', 'out', 10),
  ('Other', 'out', 11);

create table public.recurring (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  kind text not null default 'out' check (kind in ('in', 'out')),
  amount numeric(14, 3) not null check (amount >= 0),
  currency text not null default 'TND' check (currency ~ '^[A-Z]{3}$'),
  account_id uuid references public.accounts(id) on delete set null,
  category_id uuid references public.categories(id) on delete set null,
  hat text not null default 'personal' check (hat in ('personal', 'freelance', 'gecko', 'agency')),
  every text not null default 'month' check (every in ('week', 'month', 'year')),
  next_on date not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.entries (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('in', 'out', 'transfer')),
  -- planned: to receive or to pay; done: received or paid.
  status text not null default 'done' check (status in ('planned', 'done')),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  amount numeric(14, 3) not null check (amount >= 0 and amount < 1000000000),
  currency text not null default 'TND' check (currency ~ '^[A-Z]{3}$'),
  rate_to_tnd numeric(14, 6) not null default 1 check (rate_to_tnd > 0),
  account_id uuid references public.accounts(id) on delete set null,
  to_account_id uuid references public.accounts(id) on delete set null,
  -- For transfers between currencies: what arrived in the other account.
  to_amount numeric(14, 3) check (to_amount is null or to_amount >= 0),
  category_id uuid references public.categories(id) on delete set null,
  hat text not null default 'personal' check (hat in ('personal', 'freelance', 'gecko', 'agency')),
  contact_id uuid references public.contacts(id) on delete set null,
  recurring_id uuid references public.recurring(id) on delete set null,
  method text not null default '' check (method in ('', 'cash', 'transfer', 'card', 'cheque', 'd17', 'flouci', 'konnect', 'other')),
  due_on date,
  done_on date,
  note text not null default '' check (char_length(note) <= 2000),
  receipts text[] not null default '{}' check (cardinality(receipts) <= 12),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status = 'planned' or done_on is not null),
  check (kind <> 'transfer' or (account_id is not null and to_account_id is not null and account_id <> to_account_id))
);
create index entries_when on public.entries (coalesce(done_on, due_on) desc);
create index entries_account on public.entries (account_id);
create trigger entries_touch before update on public.entries for each row execute function public.touch_updated_at();

-- Monthly budget per category (month = its first day).
create table public.budgets (
  month date not null check (extract(day from month) = 1),
  category_id uuid not null references public.categories(id) on delete cascade,
  amount numeric(14, 3) not null check (amount >= 0),
  primary key (month, category_id)
);

-- The split sliders: named setups ("Lean month") of buckets that add up to 100.
create table public.split_scenarios (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  income numeric(14, 3) not null default 0 check (income >= 0),
  -- [{"name": "Rent & bills", "pct": 22, "locked": true, "category_id": "…"}]
  buckets jsonb not null default '[]' check (jsonb_typeof(buckets) = 'array' and jsonb_array_length(buckets) <= 20),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger split_touch before update on public.split_scenarios for each row execute function public.touch_updated_at();

insert into public.split_scenarios (name, income, buckets, position) values
  ('This month', 0, '[
    {"name":"Rent & bills","pct":22,"locked":true},{"name":"Food","pct":12},{"name":"Gear","pct":10},
    {"name":"Savings","pct":20},{"name":"Gym & health","pct":5},{"name":"Going out","pct":8},
    {"name":"Travel","pct":8},{"name":"Family & gifts","pct":5},{"name":"Buffer","pct":10}]', 0),
  ('Lean month', 0, '[
    {"name":"Rent & bills","pct":35,"locked":true},{"name":"Food","pct":18},{"name":"Gear","pct":0},
    {"name":"Savings","pct":15},{"name":"Gym & health","pct":5},{"name":"Going out","pct":5},
    {"name":"Travel","pct":0},{"name":"Family & gifts","pct":7},{"name":"Buffer","pct":15}]', 1),
  ('Big job month', 0, '[
    {"name":"Rent & bills","pct":12,"locked":true},{"name":"Food","pct":8},{"name":"Gear","pct":15},
    {"name":"Savings","pct":35},{"name":"Gym & health","pct":4},{"name":"Going out","pct":8},
    {"name":"Travel","pct":8},{"name":"Family & gifts","pct":5},{"name":"Buffer","pct":5}]', 2);

create table public.goals (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  target numeric(14, 3) not null check (target > 0),
  target_on date,
  -- Suggested share of each payment received, in percent.
  auto_pct numeric(5, 2) not null default 0 check (auto_pct between 0 and 100),
  note text not null default '' check (char_length(note) <= 2000),
  archived boolean not null default false,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger goals_touch before update on public.goals for each row execute function public.touch_updated_at();

create table public.goal_moves (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references public.goals(id) on delete cascade,
  amount numeric(14, 3) not null check (amount <> 0),
  on_date date not null default current_date,
  note text not null default '' check (char_length(note) <= 200),
  created_at timestamptz not null default now()
);
create index goal_moves_goal on public.goal_moves (goal_id, on_date);

select public.own_table('public.accounts');
select public.own_table('public.categories');
select public.own_table('public.recurring');
select public.own_table('public.entries');
select public.own_table('public.budgets');
select public.own_table('public.split_scenarios');
select public.own_table('public.goals');
select public.own_table('public.goal_moves');

-- Balance of every account, in its own currency, from done entries.
create function public.account_balances()
returns table (account_id uuid, balance numeric)
language sql stable security invoker set search_path = ''
as $$
  select a.id,
    a.opening_balance
    + coalesce(sum(case
        when e.kind = 'in' and e.account_id = a.id then e.amount
        when e.kind = 'out' and e.account_id = a.id then -e.amount
        when e.kind = 'transfer' and e.account_id = a.id then -e.amount
        when e.kind = 'transfer' and e.to_account_id = a.id then coalesce(e.to_amount, e.amount)
        else 0 end), 0)
  from public.accounts a
  left join public.entries e
    on e.status = 'done' and (e.account_id = a.id or e.to_account_id = a.id)
  where public.can_use()
  group by a.id, a.opening_balance
$$;
revoke all on function public.account_balances() from public, anon;
grant execute on function public.account_balances() to authenticated;

-- Receipts: a private bucket, the owner's only.
insert into storage.buckets (id, name, public) values ('receipts', 'receipts', false) on conflict do nothing;
create policy receipts_owner on storage.objects for all to authenticated
  using (bucket_id = 'receipts' and public.can_use())
  with check (bucket_id = 'receipts' and public.can_use());
