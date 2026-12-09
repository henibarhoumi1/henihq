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
