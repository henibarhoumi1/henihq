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
