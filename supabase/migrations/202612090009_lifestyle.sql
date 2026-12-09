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
