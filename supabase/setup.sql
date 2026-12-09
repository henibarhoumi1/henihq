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
-- Quotes and invoices. Lines and tax lines are stored as written; totals are worked out in the app and
-- stored with them. A sent invoice gets a public link (a long random token) that shows it, and only it.

create table public.invoice_settings (
  id boolean primary key default true check (id),
  legal_name text not null default 'Heni Barhoumi' check (char_length(legal_name) <= 160),
  trade_line text not null default 'Creative Director & Filmmaker' check (char_length(trade_line) <= 160),
  address text not null default 'Tunis, Tunisia' check (char_length(address) <= 400),
  tax_id text not null default '' check (char_length(tax_id) <= 60),
  email text not null default 'contact@henibarhoumi.com' check (char_length(email) <= 200),
  phone text not null default '+216 26 191 555' check (char_length(phone) <= 40),
  bank_name text not null default '' check (char_length(bank_name) <= 120),
  rib text not null default '' check (char_length(rib) <= 60),
  iban text not null default '' check (char_length(iban) <= 60),
  bic text not null default '' check (char_length(bic) <= 20),
  vat_registered boolean not null default false,
  default_vat numeric(5, 2) not null default 19 check (default_vat between 0 and 100),
  timbre numeric(8, 3) not null default 1 check (timbre >= 0),
  prefix text not null default 'HB' check (prefix ~ '^[A-Z0-9-]{1,10}$'),
  next_invoice integer not null default 1 check (next_invoice > 0),
  next_quote integer not null default 1 check (next_quote > 0),
  footer text not null default '' check (char_length(footer) <= 600),
  updated_at timestamptz not null default now()
);
insert into public.invoice_settings default values;

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'invoice' check (kind in ('quote', 'invoice')),
  number text not null unique check (char_length(number) between 1 and 40),
  status text not null default 'draft' check (status in ('draft', 'sent', 'accepted', 'paid', 'void')),
  contact_id uuid references public.contacts(id) on delete set null,
  -- The client as printed, kept even if the contact changes: {"name","company","address","tax_id","email"}
  client jsonb not null default '{}' check (jsonb_typeof(client) = 'object'),
  hat text not null default 'freelance' check (hat in ('personal', 'freelance', 'gecko', 'agency')),
  lang text not null default 'en' check (lang in ('en', 'fr')),
  currency text not null default 'TND' check (currency ~ '^[A-Z]{3}$'),
  title text not null default '' check (char_length(title) <= 200),
  issued_on date not null default current_date,
  due_on date,
  -- [{"label","detail","qty","unit","taxed"}]
  lines jsonb not null default '[]' check (jsonb_typeof(lines) = 'array' and jsonb_array_length(lines) <= 100),
  -- [{"label","kind":"rate"|"fixed"|"withhold","value","amount"}]
  taxes jsonb not null default '[]' check (jsonb_typeof(taxes) = 'array' and jsonb_array_length(taxes) <= 10),
  subtotal numeric(14, 3) not null default 0,
  total numeric(14, 3) not null default 0,
  notes text not null default '' check (char_length(notes) <= 4000),
  public_token text not null unique default encode(extensions.gen_random_bytes(24), 'hex'),
  from_quote_id uuid references public.invoices(id) on delete set null,
  paid_on date,
  paid_entry_id uuid references public.entries(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index invoices_recent on public.invoices (issued_on desc);
create trigger invoices_touch before update on public.invoices for each row execute function public.touch_updated_at();
create trigger invoice_settings_touch before update on public.invoice_settings for each row execute function public.touch_updated_at();

alter table public.entries add column invoice_id uuid references public.invoices(id) on delete set null;

select public.own_table('public.invoice_settings');
select public.own_table('public.invoices');

-- The next number: HB-2026-001 for invoices, HB-Q-2026-001 for quotes.
create function public.next_document_number(p_kind text)
returns text language plpgsql security definer set search_path = ''
as $$
declare s public.invoice_settings; n integer;
begin
  if not public.can_use() then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into s from public.invoice_settings where id for update;
  if p_kind = 'quote' then
    n := s.next_quote; update public.invoice_settings set next_quote = n + 1 where id;
    return s.prefix || '-Q-' || to_char(current_date, 'YYYY') || '-' || lpad(n::text, 3, '0');
  end if;
  n := s.next_invoice; update public.invoice_settings set next_invoice = n + 1 where id;
  return s.prefix || '-' || to_char(current_date, 'YYYY') || '-' || lpad(n::text, 3, '0');
end
$$;
revoke all on function public.next_document_number(text) from public, anon;
grant execute on function public.next_document_number(text) to authenticated;

-- Paid: the invoice becomes an income entry in the chosen account, once.
create function public.mark_invoice_paid(p_invoice uuid, p_account uuid, p_on date, p_method text, p_rate numeric)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare i public.invoices; e uuid; cat uuid;
begin
  if not public.can_use() then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into i from public.invoices where id = p_invoice for update;
  if i.id is null or i.kind <> 'invoice' then raise exception 'not_an_invoice' using errcode = '22023'; end if;
  if i.paid_entry_id is not null then return i.paid_entry_id; end if;
  select id into cat from public.categories
    where kind = 'in' and name = case i.hat when 'gecko' then 'Gecko' when 'agency' then 'Agency work' else 'Client work' end;
  insert into public.entries (kind, status, title, amount, currency, rate_to_tnd, account_id, category_id, hat,
                              contact_id, method, done_on, invoice_id)
  values ('in', 'done', i.number || ' · ' || coalesce(nullif(i.client ->> 'company', ''), i.client ->> 'name', 'Client'),
          i.total, i.currency, coalesce(p_rate, 1), p_account, cat, i.hat, i.contact_id,
          coalesce(nullif(p_method, ''), 'transfer'), coalesce(p_on, current_date), i.id)
  returning id into e;
  update public.invoices set status = 'paid', paid_on = coalesce(p_on, current_date), paid_entry_id = e where id = i.id;
  return e;
end
$$;
revoke all on function public.mark_invoice_paid(uuid, uuid, date, text, numeric) from public, anon;
grant execute on function public.mark_invoice_paid(uuid, uuid, date, text, numeric) to authenticated;

-- The public view of one sent document, by its token. Anyone with the link sees that document and the
-- seller's printed details, nothing else.
create function public.get_public_invoice(p_token text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'kind', i.kind, 'number', i.number, 'status', i.status, 'client', i.client, 'lang', i.lang,
    'currency', i.currency, 'title', i.title, 'issued_on', i.issued_on, 'due_on', i.due_on,
    'lines', i.lines, 'taxes', i.taxes, 'subtotal', i.subtotal, 'total', i.total, 'notes', i.notes,
    'paid_on', i.paid_on,
    'seller', jsonb_build_object('legal_name', s.legal_name, 'trade_line', s.trade_line, 'address', s.address,
      'tax_id', s.tax_id, 'email', s.email, 'phone', s.phone, 'bank_name', s.bank_name, 'rib', s.rib,
      'iban', s.iban, 'bic', s.bic, 'footer', s.footer))
  from public.invoices i cross join public.invoice_settings s
  where char_length(p_token) = 48 and i.public_token = p_token and i.status in ('sent', 'accepted', 'paid')
$$;
revoke all on function public.get_public_invoice(text) from public;
grant execute on function public.get_public_invoice(text) to anon, authenticated;
-- Training. The exercise library itself ships with the app (public/exercises.json, public domain);
-- here live your own exercises and machines, the workouts you build, and every set you log.

create table public.custom_exercises (
  id text primary key default ('my-' || replace(gen_random_uuid()::text, '-', '')),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  equipment text not null default 'machine' check (char_length(equipment) <= 40),
  muscles text[] not null default '{}' check (cardinality(muscles) <= 10),
  secondary text[] not null default '{}' check (cardinality(secondary) <= 10),
  notes text not null default '' check (char_length(notes) <= 2000),
  -- A photo of the machine at your gym, in the private "training" bucket.
  photo text not null default '' check (char_length(photo) <= 300),
  created_at timestamptz not null default now()
);

create table public.workouts (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  note text not null default '' check (char_length(note) <= 1000),
  -- [{"ex": "Barbell_Bench_Press_-_Medium_Grip", "rest": 90, "note": "", "sets": [{"reps": 8, "weight": 80}]}]
  items jsonb not null default '[]' check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) <= 40),
  position integer not null default 0,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger workouts_touch before update on public.workouts for each row execute function public.touch_updated_at();

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  workout_id uuid references public.workouts(id) on delete set null,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  -- The plan as it was when the session started, so editing the workout later never rewrites history.
  plan jsonb not null default '[]' check (jsonb_typeof(plan) = 'array'),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  feel smallint check (feel between 1 and 5),
  note text not null default '' check (char_length(note) <= 2000)
);
create index sessions_recent on public.sessions (started_at desc);

-- Ids come from the phone, so a set logged without signal and sent twice is stored once.
create table public.session_sets (
  id uuid primary key,
  session_id uuid not null references public.sessions(id) on delete cascade,
  ex text not null check (char_length(ex) between 1 and 120),
  item_no smallint not null default 0,
  set_no smallint not null default 1,
  weight numeric(6, 2) not null default 0 check (weight >= 0 and weight < 1000),
  reps smallint not null default 0 check (reps >= 0 and reps < 1000),
  kind text not null default 'work' check (kind in ('warmup', 'work')),
  done_at timestamptz not null default now()
);
create index session_sets_ex on public.session_sets (ex, done_at desc);
create index session_sets_session on public.session_sets (session_id);

select public.own_table('public.custom_exercises');
select public.own_table('public.workouts');
select public.own_table('public.sessions');
select public.own_table('public.session_sets');

insert into storage.buckets (id, name, public) values ('training', 'training', false) on conflict do nothing;
create policy training_owner on storage.objects for all to authenticated
  using (bucket_id = 'training' and public.can_use())
  with check (bucket_id = 'training' and public.can_use());

-- Three days to start from; change them freely.
insert into public.workouts (name, position, items) values
  ('Push', 0, '[
    {"ex":"Barbell_Bench_Press_-_Medium_Grip","rest":120,"sets":[{"reps":8,"weight":60},{"reps":8,"weight":60},{"reps":8,"weight":60}]},
    {"ex":"Incline_Dumbbell_Press","rest":90,"sets":[{"reps":10,"weight":24},{"reps":10,"weight":24},{"reps":10,"weight":24}]},
    {"ex":"Seated_Dumbbell_Press","rest":90,"sets":[{"reps":10,"weight":18},{"reps":10,"weight":18},{"reps":10,"weight":18}]},
    {"ex":"Side_Lateral_Raise","rest":60,"sets":[{"reps":15,"weight":8},{"reps":15,"weight":8},{"reps":15,"weight":8}]},
    {"ex":"Triceps_Pushdown","rest":60,"sets":[{"reps":12,"weight":25},{"reps":12,"weight":25},{"reps":12,"weight":25}]}]'),
  ('Pull', 1, '[
    {"ex":"Wide-Grip_Lat_Pulldown","rest":90,"sets":[{"reps":10,"weight":50},{"reps":10,"weight":50},{"reps":10,"weight":50}]},
    {"ex":"Seated_Cable_Rows","rest":90,"sets":[{"reps":10,"weight":50},{"reps":10,"weight":50},{"reps":10,"weight":50}]},
    {"ex":"Bent_Over_Barbell_Row","rest":120,"sets":[{"reps":8,"weight":50},{"reps":8,"weight":50},{"reps":8,"weight":50}]},
    {"ex":"Face_Pull","rest":60,"sets":[{"reps":15,"weight":20},{"reps":15,"weight":20},{"reps":15,"weight":20}]},
    {"ex":"Dumbbell_Bicep_Curl","rest":60,"sets":[{"reps":12,"weight":12},{"reps":12,"weight":12},{"reps":12,"weight":12}]}]'),
  ('Legs', 2, '[
    {"ex":"Barbell_Squat","rest":150,"sets":[{"reps":6,"weight":80},{"reps":6,"weight":80},{"reps":6,"weight":80}]},
    {"ex":"Romanian_Deadlift","rest":120,"sets":[{"reps":8,"weight":70},{"reps":8,"weight":70},{"reps":8,"weight":70}]},
    {"ex":"Leg_Press","rest":90,"sets":[{"reps":12,"weight":120},{"reps":12,"weight":120},{"reps":12,"weight":120}]},
    {"ex":"Lying_Leg_Curls","rest":60,"sets":[{"reps":12,"weight":35},{"reps":12,"weight":35},{"reps":12,"weight":35}]},
    {"ex":"Standing_Calf_Raises","rest":60,"sets":[{"reps":15,"weight":60},{"reps":15,"weight":60},{"reps":15,"weight":60}]}]');
-- Work: contacts get what a relationship needs, leads run from first message to won, and the website's
-- "Discuss a project" form drops straight into Leads.

alter table public.contacts
  add column keep_in_touch_days integer check (keep_in_touch_days is null or keep_in_touch_days between 1 and 730),
  add column last_contact_on date,
  add column birthday date,
  add column day_rate numeric(12, 3) check (day_rate is null or day_rate >= 0),
  add column how_met text not null default '' check (char_length(how_met) <= 300);

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 160),
  company text not null default '' check (char_length(company) <= 160),
  contact_id uuid references public.contacts(id) on delete set null,
  email text not null default '' check (char_length(email) <= 200),
  phone text not null default '' check (char_length(phone) <= 40),
  instagram text not null default '' check (char_length(instagram) <= 80),
  source text not null default 'other' check (source in ('instagram', 'referral', 'website', 'whatsapp', 'email', 'event', 'other')),
  stage text not null default 'new' check (stage in ('new', 'contacted', 'talking', 'proposal', 'won', 'lost')),
  kind text not null default '' check (char_length(kind) <= 120),
  value numeric(14, 3) check (value is null or value >= 0),
  currency text not null default 'TND' check (currency ~ '^[A-Z]{3}$'),
  hat text not null default 'freelance' check (hat in ('personal', 'freelance', 'gecko', 'agency')),
  next_on date,
  next_action text not null default '' check (char_length(next_action) <= 200),
  notes text not null default '' check (char_length(notes) <= 8000),
  lost_reason text not null default '' check (char_length(lost_reason) <= 300),
  -- [{"at": "2026-12-09T10:00:00Z", "kind": "message", "text": "Sent rates on WhatsApp"}]
  log jsonb not null default '[]' check (jsonb_typeof(log) = 'array' and jsonb_array_length(log) <= 500),
  won_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index leads_next on public.leads (next_on) where stage not in ('won', 'lost');
create trigger leads_touch before update on public.leads for each row execute function public.touch_updated_at();

create table public.message_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  body text not null check (char_length(body) between 1 and 4000),
  position integer not null default 0
);
insert into public.message_templates (name, body, position) values
  ('First message', 'Hi {first}, I''m Heni, a creative director and filmmaker in Tunis. I''ve been following {company} and I have an idea for a short film around your next launch. Would you be open to a 15-minute call this week? My work: henibarhoumi.com', 0),
  ('Follow-up', 'Hi {first}, just coming back to my last message. Happy to send a one-page idea first if that''s easier. No pressure either way.', 1),
  ('After a call', 'Thanks for the call today, {first}. As promised, I''ll send the proposal by {date}. Anything you want me to include, tell me.', 2),
  ('Proposal sent', 'Hi {first}, the proposal for {company} is in your inbox. I''m around if you want to go through it together.', 3),
  ('Premier message (FR)', 'Bonjour {first}, je suis Heni, directeur créatif et réalisateur à Tunis. J''ai une idée de film court pour {company}. Seriez-vous disponible pour un appel de 15 minutes cette semaine ? Mon travail : henibarhoumi.com', 4);

select public.own_table('public.leads');
select public.own_table('public.message_templates');

-- The website form. Anyone can call it, signed out: it only ever adds one lead, with checks on every
-- field, a hidden trap field for bots, and limits so nobody can flood it.
create table public.inquiry_log (at timestamptz not null default now(), email text not null);
alter table public.inquiry_log enable row level security;
revoke all on public.inquiry_log from public, anon, authenticated;

create function public.submit_inquiry(p_name text, p_email text, p_phone text, p_kind text, p_budget text, p_message text, p_trap text default '')
returns boolean language plpgsql security definer set search_path = ''
as $$
declare n text := btrim(coalesce(p_name, '')); e text := lower(btrim(coalesce(p_email, '')));
begin
  if coalesce(p_trap, '') <> '' then return true; end if;  -- a bot filled the hidden field: pretend it worked
  if char_length(n) not between 1 and 120 or e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(e) > 200
     or char_length(coalesce(p_message, '')) not between 1 and 4000 or char_length(coalesce(p_phone, '')) > 40
     or char_length(coalesce(p_kind, '')) > 120 or char_length(coalesce(p_budget, '')) > 80 then
    raise exception 'invalid_inquiry' using errcode = '22023';
  end if;
  if (select count(*) from public.inquiry_log where email = e and at > now() - interval '1 day') >= 3
     or (select count(*) from public.inquiry_log where at > now() - interval '1 hour') >= 30 then
    raise exception 'too_many' using errcode = '54000';
  end if;
  insert into public.inquiry_log (email) values (e);
  insert into public.leads (name, email, phone, source, kind, next_on, next_action, notes, log)
  values (n, e, coalesce(p_phone, ''), 'website', coalesce(p_kind, ''), current_date, 'Reply to the website inquiry',
          btrim(coalesce(p_message, '')) || case when coalesce(p_budget, '') <> '' then E'\n\nBudget: ' || p_budget else '' end,
          jsonb_build_array(jsonb_build_object('at', now(), 'kind', 'website', 'text', 'Sent the form on henibarhoumi.com')));
  return true;
end
$$;
revoke all on function public.submit_inquiry(text, text, text, text, text, text, text) from public;
grant execute on function public.submit_inquiry(text, text, text, text, text, text, text) to anon, authenticated;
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
-- Nutrition: your body numbers for the daily target, foods (yours and ones found by barcode), what you
-- ate, and your weight. Vault: passwords and private notes, encrypted on your device with a key made from
-- your passphrase. The database only ever holds scrambled text it cannot read.

create table public.nutrition_profile (
  id boolean primary key default true check (id),
  sex text not null default 'male' check (sex in ('male', 'female')),
  birth_year integer check (birth_year between 1920 and 2020),
  height_cm numeric(5, 1) check (height_cm between 100 and 250),
  activity numeric(4, 3) not null default 1.55 check (activity between 1.1 and 2.0),
  goal text not null default 'maintain' check (goal in ('cut', 'maintain', 'bulk')),
  protein_per_kg numeric(3, 1) not null default 2.0 check (protein_per_kg between 0.8 and 3.0),
  updated_at timestamptz not null default now()
);
insert into public.nutrition_profile default values;

create table public.foods (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 160),
  -- Per 100 g (or 100 ml).
  kcal numeric(7, 1) not null check (kcal >= 0),
  protein numeric(6, 1) not null default 0 check (protein >= 0),
  carbs numeric(6, 1) not null default 0 check (carbs >= 0),
  fat numeric(6, 1) not null default 0 check (fat >= 0),
  serving_g numeric(7, 1) check (serving_g is null or serving_g > 0),
  serving_name text not null default '' check (char_length(serving_name) <= 60),
  barcode text unique check (barcode is null or barcode ~ '^[0-9]{6,14}$'),
  source text not null default 'mine' check (source in ('mine', 'starter', 'openfoodfacts')),
  created_at timestamptz not null default now()
);

-- A starting set, typical values per 100 g, rounded. Change any of them to match what you actually eat.
insert into public.foods (name, kcal, protein, carbs, fat, serving_g, serving_name, source) values
  ('Chicken breast, cooked', 165, 31, 0, 3.6, 150, 'portion', 'starter'),
  ('Eggs', 143, 12.6, 0.7, 9.5, 50, '1 egg', 'starter'),
  ('Tuna in oil, drained', 198, 29, 0, 8, 80, '1 tin', 'starter'),
  ('Beef, lean, cooked', 217, 26, 0, 12, 150, 'portion', 'starter'),
  ('Salmon, cooked', 206, 22, 0, 12, 150, 'portion', 'starter'),
  ('Greek yoghurt, plain', 97, 9, 4, 5, 170, '1 pot', 'starter'),
  ('Whey protein', 390, 78, 8, 6, 30, '1 scoop', 'starter'),
  ('Milk, whole', 61, 3.2, 4.8, 3.3, 250, '1 glass', 'starter'),
  ('Ricotta (ricotta tunisienne)', 174, 11, 3, 13, 100, 'portion', 'starter'),
  ('White rice, cooked', 130, 2.7, 28, 0.3, 200, 'plate', 'starter'),
  ('Couscous, cooked', 112, 3.8, 23, 0.2, 250, 'plate', 'starter'),
  ('Pasta, cooked', 158, 5.8, 31, 0.9, 220, 'plate', 'starter'),
  ('Baguette', 270, 9, 53, 3, 60, 'quarter', 'starter'),
  ('Tabouna bread', 275, 8, 52, 4, 80, 'piece', 'starter'),
  ('Oats', 389, 17, 66, 7, 50, 'bowl', 'starter'),
  ('Potatoes, boiled', 87, 1.9, 20, 0.1, 200, 'portion', 'starter'),
  ('Chickpeas, cooked', 164, 8.9, 27, 2.6, 150, 'portion', 'starter'),
  ('Lentils, cooked', 116, 9, 20, 0.4, 200, 'bowl', 'starter'),
  ('Lablabi', 120, 6, 15, 4, 400, 'bowl', 'starter'),
  ('Ojja with eggs', 140, 7, 6, 10, 300, 'plate', 'starter'),
  ('Brik with egg', 250, 9, 20, 15, 120, '1 brik', 'starter'),
  ('Salade mechouia', 75, 1.5, 7, 5, 150, 'portion', 'starter'),
  ('Kafteji', 160, 4, 12, 11, 250, 'plate', 'starter'),
  ('Fricassé', 280, 9, 30, 14, 130, '1 fricassé', 'starter'),
  ('Mloukhia', 130, 10, 4, 8, 300, 'plate', 'starter'),
  ('Olive oil', 884, 0, 0, 100, 10, '1 tbsp', 'starter'),
  ('Harissa', 70, 3, 10, 2, 15, '1 tbsp', 'starter'),
  ('Banana', 89, 1.1, 23, 0.3, 120, '1 banana', 'starter'),
  ('Apple', 52, 0.3, 14, 0.2, 180, '1 apple', 'starter'),
  ('Dates (deglet nour)', 282, 2.5, 75, 0.4, 8, '1 date', 'starter'),
  ('Orange', 47, 0.9, 12, 0.1, 150, '1 orange', 'starter'),
  ('Almonds', 579, 21, 22, 50, 30, 'handful', 'starter'),
  ('Peanut butter', 588, 25, 20, 50, 16, '1 tbsp', 'starter'),
  ('Cheese, gouda-type', 356, 25, 2, 27, 30, 'slice', 'starter'),
  ('Avocado', 160, 2, 9, 15, 100, 'half', 'starter'),
  ('Tomato', 18, 0.9, 3.9, 0.2, 120, '1 tomato', 'starter'),
  ('Cucumber', 15, 0.7, 3.6, 0.1, 150, 'portion', 'starter'),
  ('Coffee with milk (café crème)', 45, 2.4, 3.6, 2.4, 150, '1 cup', 'starter'),
  ('Orange juice, fresh', 45, 0.7, 10, 0.2, 250, '1 glass', 'starter'),
  ('Coca-Cola', 42, 0, 10.6, 0, 330, '1 can', 'starter'),
  ('Pizza, cheese', 266, 11, 33, 10, 110, '1 slice', 'starter'),
  ('Shawarma sandwich', 230, 12, 25, 9, 300, '1 sandwich', 'starter');

create table public.food_log (
  id uuid primary key default gen_random_uuid(),
  day date not null default current_date,
  meal text not null default 'lunch' check (meal in ('breakfast', 'lunch', 'dinner', 'snack')),
  food_id uuid references public.foods(id) on delete set null,
  name text not null check (char_length(btrim(name)) between 1 and 160),
  grams numeric(7, 1) not null default 100 check (grams >= 0),
  kcal numeric(7, 1) not null check (kcal >= 0),
  protein numeric(6, 1) not null default 0, carbs numeric(6, 1) not null default 0, fat numeric(6, 1) not null default 0,
  created_at timestamptz not null default now()
);
create index food_log_day on public.food_log (day);

create table public.body_weights (
  day date primary key,
  kg numeric(5, 2) not null check (kg between 30 and 300)
);

select public.own_table('public.nutrition_profile');
select public.own_table('public.foods');
select public.own_table('public.food_log');
select public.own_table('public.body_weights');

-- The vault. salt and the check value are not secret on their own; the key never leaves the device.
create table public.vault_meta (
  id boolean primary key default true check (id),
  salt text not null check (char_length(salt) between 16 and 64),
  -- {"alg": "argon2id", "m": 65536, "t": 3, "p": 1}
  kdf jsonb not null check (jsonb_typeof(kdf) = 'object'),
  -- "hq-vault-v1" encrypted with the key: opens only with the right passphrase.
  check_value text not null check (char_length(check_value) <= 400),
  created_at timestamptz not null default now()
);

create table public.vault_items (
  id uuid primary key default gen_random_uuid(),
  -- Everything about the item (name, site, username, password, notes) is inside the ciphertext.
  ciphertext text not null check (char_length(ciphertext) <= 200000),
  updated_at timestamptz not null default now()
);
create trigger vault_items_touch before update on public.vault_items for each row execute function public.touch_updated_at();

select public.own_table('public.vault_meta');
select public.own_table('public.vault_items');

-- Sealed: journal notes and habits that only the vault key opens.
alter table public.notes add column sealed boolean not null default false;
alter table public.checkins add column sealed text not null default '' check (char_length(sealed) <= 4000);
update public.settings set habits = (
  select jsonb_agg(case when h ->> 'key' = 's' then h || '{"sealed": true}' else h end) from jsonb_array_elements(habits) h
);
-- Lifestyle: water and creatine each day, cardio with calories burned, and a weight-change pace for the
-- calorie target (a slider from losing 1 kg a week to gaining 0.75).

alter table public.checkins
  add column water_ml integer not null default 0 check (water_ml between 0 and 20000),
  add column creatine_g numeric(4, 1) not null default 0 check (creatine_g between 0 and 50);

alter table public.nutrition_profile
  add column rate_kg_week numeric(3, 2) not null default 0 check (rate_kg_week between -1 and 0.75),
  add column water_goal_ml integer check (water_goal_ml is null or water_goal_ml between 500 and 8000),
  add column creatine_goal_g numeric(4, 1) not null default 5 check (creatine_goal_g between 0 and 20),
  add column weight_kg numeric(5, 2) check (weight_kg is null or weight_kg between 30 and 300);

create table public.cardio (
  id uuid primary key default gen_random_uuid(),
  day date not null default current_date,
  kind text not null check (kind in ('run', 'walk', 'bike', 'stationary_bike', 'row', 'swim', 'elliptical', 'stairs', 'jump_rope', 'hiit', 'football', 'padel', 'boxing', 'other')),
  minutes numeric(5, 1) not null check (minutes > 0 and minutes <= 1440),
  distance_km numeric(6, 2) check (distance_km is null or distance_km >= 0),
  intensity text not null default 'moderate' check (intensity in ('easy', 'moderate', 'hard')),
  kcal integer not null default 0 check (kcal between 0 and 10000),
  note text not null default '' check (char_length(note) <= 500),
  created_at timestamptz not null default now()
);
create index cardio_day on public.cardio (day desc);

-- Calories burned lifting, worked out when a session ends, so the day's total is simple to add up.
alter table public.sessions add column kcal integer check (kcal is null or kcal between 0 and 10000);

select public.own_table('public.cardio');

-- Water used to be a habit counter; it has its own field now.
update public.settings set habits = coalesce((select jsonb_agg(h) from jsonb_array_elements(habits) h where h ->> 'key' <> 'water'), '[]');
-- Nutrition around what Heni actually eats. Foods get real portions (1 can, 1 glass, 1 slice, a small /
-- regular / large makloub), favourites, an "estimate" flag for meals whose recipe varies, an optional list
-- of ingredients (recipes), and saved meals. No fruit or vegetables in the library apart from potatoes and
-- tomato sauce.

alter table public.foods
  add column unit text not null default 'g' check (unit in ('g', 'ml')),
  -- [{"name": "1 can, drained", "g": 112}]: grams (or ml) in each portion. The first is the default.
  add column servings jsonb not null default '[]' check (jsonb_typeof(servings) = 'array' and jsonb_array_length(servings) <= 12),
  add column favorite boolean not null default false,
  add column estimate boolean not null default false,
  add column note text not null default '' check (char_length(note) <= 1000),
  -- A recipe: [{"food_id": "…", "name": "Eggs", "grams": 150}]. Its values above are worked out from these.
  add column recipe jsonb check (recipe is null or (jsonb_typeof(recipe) = 'array' and jsonb_array_length(recipe) <= 40)),
  -- The name without case, accents, spaces or punctuation, so "Makloub" and "makloub " can't both exist.
  add column norm text generated always as (
    lower(regexp_replace(translate(name, 'éèêëàâäîïôöùûüçÉÈÊÀÂÎÔÛÇ', 'eeeeaaaiioouuucEEEAAIOUC'), '[^a-zA-Z0-9]+', '', 'g'))
  ) stored;

update public.foods set servings = jsonb_build_array(jsonb_build_object('name', coalesce(nullif(serving_name, ''), 'portion'), 'g', serving_g))
  where serving_g is not null;

-- Fruit and vegetables out (and dishes built on them). Anything already used in the log stays.
delete from public.foods f
where f.source = 'starter'
  and f.name in ('Tomato', 'Cucumber', 'Avocado', 'Banana', 'Apple', 'Orange', 'Dates (deglet nour)', 'Orange juice, fresh',
                 'Salade mechouia', 'Kafteji', 'Mloukhia', 'Ojja with eggs', 'Lablabi', 'Chickpeas, cooked', 'Lentils, cooked',
                 'Harissa', 'Beef, lean, cooked', 'Pizza, cheese', 'Chicken breast, cooked', 'Tuna in oil, drained', 'Milk, whole',
                 'Oats', 'Potatoes, boiled', 'Cheese, gouda-type', 'Eggs', 'Almonds', 'Greek yoghurt, plain')
  and not exists (select 1 from public.food_log l where l.food_id = f.id);

create unique index foods_norm on public.foods (norm);

-- The library. Per 100 g (or 100 ml). estimate = true where the recipe or brand changes the numbers a lot:
-- those are starting points to replace with your own version.
insert into public.foods (name, kcal, protein, carbs, fat, unit, servings, estimate, note, source) values
  -- Protein
  ('Chicken breast, grilled', 165, 31, 0, 3.6, 'g', '[{"name":"portion","g":150},{"name":"whole breast","g":200}]', false, 'USDA values, cooked weight.', 'starter'),
  ('Chicken leg, roasted, with skin', 229, 23.3, 0, 14.7, 'g', '[{"name":"1 leg, meat only","g":150}]', false, 'USDA values, cooked meat without bone.', 'starter'),
  ('Chicken escalope, breaded', 260, 18, 12, 15, 'g', '[{"name":"1 escalope","g":150}]', true, 'Fried breaded chicken; oil and breading vary.', 'starter'),
  ('Fish, grilled (white fish)', 130, 24, 0, 3.5, 'g', '[{"name":"1 fish, edible part","g":200},{"name":"portion","g":150}]', true, 'Sea bream, sea bass and similar; oily fish has more fat.', 'starter'),
  ('Salmon, cooked', 206, 22, 0, 12, 'g', '[{"name":"portion","g":150}]', false, 'USDA values.', 'starter'),
  ('Tuna in oil, drained', 198, 29.1, 0, 8.2, 'g', '[{"name":"1 can (160 g can, drained)","g":112},{"name":"1 small can (80 g, drained)","g":56}]', false, 'USDA values. Drained weights are typical for Tunisian cans: check yours.', 'starter'),
  ('Tuna in water, drained', 116, 25.5, 0, 0.8, 'g', '[{"name":"1 can (160 g can, drained)","g":112}]', false, 'USDA values. The lean choice for a cut.', 'starter'),
  ('Beef steak, grilled', 243, 27, 0, 14.2, 'g', '[{"name":"1 steak","g":200},{"name":"small steak","g":150}]', false, 'USDA sirloin, lean and fat, cooked.', 'starter'),
  ('Hamburger patty, beef', 260, 26, 0, 17, 'g', '[{"name":"1 patty","g":100}]', true, 'Cooked; depends on the fat in the mince.', 'starter'),
  ('Hamburger sandwich', 250, 13, 25, 11, 'g', '[{"name":"1 burger","g":200},{"name":"double burger","g":300}]', true, 'One patty, bun, cheese and sauce. Restaurants vary a lot.', 'starter'),
  ('Salami', 336, 21.9, 1.2, 26.3, 'g', '[{"name":"1 slice","g":10},{"name":"5 slices","g":50}]', true, 'Beef or chicken salami; brands vary. Scan yours to replace.', 'starter'),
  ('Jambon (turkey ham)', 110, 18, 2, 3.5, 'g', '[{"name":"1 slice","g":20}]', true, 'Jambon de dinde; brands vary. Scan yours to replace.', 'starter'),
  ('Eggs', 143, 12.6, 0.7, 9.5, 'g', '[{"name":"1 egg","g":50},{"name":"2 eggs","g":100},{"name":"3 eggs","g":150}]', false, 'USDA values, without shell.', 'starter'),
  ('Omelet, plain', 154, 10.6, 0.6, 11.7, 'g', '[{"name":"2-egg omelet","g":120},{"name":"3-egg omelet","g":180}]', false, 'USDA values, eggs cooked with a little fat.', 'starter'),
  ('Lewi omelet', 154, 10.6, 0.6, 11.7, 'g', '[{"name":"1 omelet","g":180}]', true, 'Your usual. These are plain-omelet numbers for now: open it, add what goes in under Ingredients, and the numbers become yours.', 'starter'),
  -- Dairy
  ('Milk, half-skimmed', 46, 3.2, 4.8, 1.6, 'ml', '[{"name":"1 glass","g":250},{"name":"1 bowl","g":300}]', false, 'Demi-écrémé, 1.5% fat.', 'starter'),
  ('Milk, whole', 61, 3.2, 4.8, 3.3, 'ml', '[{"name":"1 glass","g":250},{"name":"1 bowl","g":300}]', false, 'USDA values.', 'starter'),
  ('Cheese, gouda or edam', 357, 25, 1.4, 28, 'g', '[{"name":"1 slice","g":20},{"name":"2 slices","g":40}]', false, 'USDA edam values.', 'starter'),
  ('Triangle cheese', 240, 10, 7, 19, 'g', '[{"name":"1 triangle","g":16},{"name":"2 triangles","g":32}]', true, 'Processed cheese portions (Vache qui rit type). Brands vary: scan your box to replace.', 'starter'),
  ('Yogurt, plain', 61, 3.5, 4.7, 3.3, 'g', '[{"name":"1 pot","g":110}]', false, 'USDA whole-milk yogurt. Pot size is typical: check yours.', 'starter'),
  ('Yogurt, sweetened', 95, 3.5, 15, 2.5, 'g', '[{"name":"1 pot","g":110}]', true, 'Vanilla, caramel, chocolate and similar.', 'starter'),
  -- Carbs and meals
  ('Potatoes, boiled', 87, 1.9, 20, 0.1, 'g', '[{"name":"portion","g":200}]', false, 'USDA values.', 'starter'),
  ('French fries', 312, 3.4, 41, 15, 'g', '[{"name":"small portion","g":100},{"name":"portion","g":150},{"name":"large portion","g":220}]', false, 'USDA fried potatoes. Home fries in more oil run higher.', 'starter'),
  ('Tomato sauce', 24, 1.2, 5.3, 0.3, 'g', '[{"name":"2 tbsp","g":30},{"name":"portion","g":100}]', false, 'USDA plain tomato sauce. Oil added in cooking is extra.', 'starter'),
  ('Oats', 389, 16.9, 66.3, 6.9, 'g', '[{"name":"1 bowl","g":50},{"name":"big bowl","g":80}]', false, 'USDA values, dry.', 'starter'),
  ('Pizza', 266, 11.4, 33, 9.7, 'g', '[{"name":"1 slice","g":110},{"name":"half medium pizza","g":330},{"name":"whole medium pizza","g":660}]', true, 'Cheese pizza (USDA). Toppings, crust and cheese change it.', 'starter'),
  ('Makloub, small', 240, 11, 26, 10, 'g', '[{"name":"1 small makloub","g":250}]', true, 'About 600 kcal. Folded pizza-dough sandwich; what goes inside changes everything. Set your own version''s numbers.', 'starter'),
  ('Makloub, regular', 240, 11, 26, 10, 'g', '[{"name":"1 makloub","g":350}]', true, 'About 840 kcal. Folded pizza-dough sandwich; what goes inside changes everything. Set your own version''s numbers.', 'starter'),
  ('Makloub, large', 240, 11, 26, 10, 'g', '[{"name":"1 large makloub","g":450}]', true, 'About 1,080 kcal. Folded pizza-dough sandwich; what goes inside changes everything. Set your own version''s numbers.', 'starter'),
  ('Malfouf, small', 230, 10, 26, 9.5, 'g', '[{"name":"1 small malfouf","g":250}]', true, 'About 575 kcal. Rolled flatbread sandwich; fillings vary. Set your own version''s numbers.', 'starter'),
  ('Malfouf, regular', 230, 10, 26, 9.5, 'g', '[{"name":"1 malfouf","g":320}]', true, 'About 735 kcal. Rolled flatbread sandwich; fillings vary. Set your own version''s numbers.', 'starter'),
  ('Malfouf, large', 230, 10, 26, 9.5, 'g', '[{"name":"1 large malfouf","g":400}]', true, 'About 920 kcal. Rolled flatbread sandwich; fillings vary. Set your own version''s numbers.', 'starter'),
  ('Chapati, small', 250, 10, 25, 12, 'g', '[{"name":"1 small chapati","g":180}]', true, 'About 450 kcal. Fried bread sandwich; fillings vary. Set your own version''s numbers.', 'starter'),
  ('Chapati, regular', 250, 10, 25, 12, 'g', '[{"name":"1 chapati","g":250}]', true, 'About 625 kcal. Fried bread sandwich; fillings vary. Set your own version''s numbers.', 'starter'),
  ('Chapati, large', 250, 10, 25, 12, 'g', '[{"name":"1 large chapati","g":320}]', true, 'About 800 kcal. Fried bread sandwich; fillings vary. Set your own version''s numbers.', 'starter'),
  -- Snacks
  ('Nuts, mixed', 600, 18, 22, 52, 'g', '[{"name":"1 handful","g":30},{"name":"small bag","g":50}]', true, 'Roasted mixed nuts; the mix changes it a little.', 'starter'),
  ('Almonds', 579, 21, 22, 50, 'g', '[{"name":"1 handful","g":30}]', false, 'USDA values.', 'starter'),
  ('Cake, homemade', 380, 5, 50, 18, 'g', '[{"name":"1 slice","g":70}]', true, 'Sponge or pound cake; recipes vary.', 'starter'),
  ('Packaged cake', 420, 5, 56, 19, 'g', '[{"name":"1 cake","g":40},{"name":"2 cakes","g":80}]', true, 'Individually wrapped cakes. Scan the barcode of yours to replace.', 'starter')
on conflict (norm) do nothing;

-- Portions for the starters that stayed.
update public.foods set servings = '[{"name":"1 can","g":330}]', unit = 'ml' where name = 'Coca-Cola' and source = 'starter';
update public.foods set servings = '[{"name":"1 cup","g":150}]', unit = 'ml' where name = 'Coffee with milk (café crème)' and source = 'starter';
update public.foods set servings = '[{"name":"1 scoop","g":30}]' where name = 'Whey protein' and source = 'starter';
update public.foods set servings = '[{"name":"1 tbsp","g":10}]' where name = 'Olive oil' and source = 'starter';
update public.foods set servings = '[{"name":"quarter baguette","g":60},{"name":"half baguette","g":120}]' where name = 'Baguette' and source = 'starter';
update public.foods set estimate = true where source = 'starter' and name in ('Brik with egg', 'Fricassé', 'Shawarma sandwich', 'Tabouna bread', 'Ricotta (ricotta tunisienne)');

-- Saved meals: a combination added back with one tap.
create table public.meals (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  -- [{"food_id": "…", "name": "Oats", "grams": 50}]
  items jsonb not null default '[]' check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 30),
  favorite boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger meals_touch before update on public.meals for each row execute function public.touch_updated_at();
select public.own_table('public.meals');

-- Heni's baseline (22, about 175 cm), only where nothing is saved yet. Losing fat while building muscle:
-- half a kilo a week with protein kept high. All of it stays editable in the calculator.
update public.nutrition_profile set
  birth_year = coalesce(birth_year, 2004),
  height_cm = coalesce(height_cm, 175),
  weight_kg = coalesce(weight_kg, 110),
  rate_kg_week = case when rate_kg_week = 0 and goal = 'maintain' then -0.5 else rate_kg_week end,
  protein_per_kg = case when protein_per_kg = 2.0 then 1.6 else protein_per_kg end,
  water_goal_ml = coalesce(water_goal_ml, 2500)
where id;
-- Subscriptions are recurring bills marked as such, with an optional date to decide by (cancel or keep)
-- and a note. Nothing is removed or rewritten.
alter table public.recurring
  add column subscription boolean not null default false,
  add column cancel_by date,
  add column note text not null default '' check (char_length(note) <= 500);

-- Recurring bills already filed under Software are almost always subscriptions.
update public.recurring r set subscription = true
from public.categories c
where r.category_id = c.id and c.name = 'Software' and r.kind = 'out';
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

-- Files: the storage service doesn't pass HQ's device header, so photos and receipts stay owner-only
-- (added alongside the older rules, which they widen).
create policy receipts_owner_files on storage.objects for all to authenticated
  using (bucket_id = 'receipts' and public.is_owner()) with check (bucket_id = 'receipts' and public.is_owner());
create policy training_owner_files on storage.objects for all to authenticated
  using (bucket_id = 'training' and public.is_owner()) with check (bucket_id = 'training' and public.is_owner());
create policy gallery_owner_files on storage.objects for all to authenticated
  using (bucket_id = 'gallery' and public.is_owner()) with check (bucket_id = 'gallery' and public.is_owner());

-- ── Money ─────────────────────────────────────────────────────────────────────────────────────────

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
-- Wafacash, Western Union and PayPal as payment methods.
alter table public.entries drop constraint if exists entries_method_check;
alter table public.entries add constraint entries_method_check
  check (method in ('', 'cash', 'transfer', 'card', 'cheque', 'd17', 'flouci', 'konnect', 'wafacash', 'western_union', 'paypal', 'other'));
-- Supabase refuses UPDATE without WHERE (safeupdate); the lock is one row, so say which.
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
    return public.new_device(p_label);
  end if;
  update public.office_lock set failed = l.failed + 1,
    locked_until = case when l.failed + 1 >= 5 then now() + make_interval(mins => 15 * (l.failed + 1 - 4)) else null end
  where id;
  return null;
end $$;
