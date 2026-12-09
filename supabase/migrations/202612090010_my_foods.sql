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
