-- Who can see what. Each block raises if a rule is broken.
insert into auth.users values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');

create function pg_temp.as_user(uid text, aal text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid, false);
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'aal', aal)::text, false);
  execute 'set role authenticated';
end $$;

-- 1. Heni claims the office; a second person can't.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a', 'aal1');
select public.claim_office();
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b', 'aal1');
do $$ begin
  begin perform public.claim_office(); raise exception 'second claim worked';
  exception when insufficient_privilege then null; end;
end $$;

-- 2. The other person sees nothing and can't write.
do $$ begin
  if (select count(*) from public.categories) <> 0 then raise exception 'stranger reads categories'; end if;
  begin insert into public.accounts (name) values ('x'); raise exception 'stranger wrote';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- 3. Heni works with money.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a', 'aal1');
insert into public.accounts (id, name, opening_balance) values ('00000000-0000-0000-0000-0000000000c1', 'Bank', 1000);
insert into public.accounts (id, name, currency, kind) values ('00000000-0000-0000-0000-0000000000c2', 'EUR', 'EUR', 'foreign');
insert into public.entries (kind, title, amount, account_id, done_on) values ('out', 'Rent', 400, '00000000-0000-0000-0000-0000000000c1', current_date);
insert into public.entries (kind, title, amount, account_id, to_account_id, to_amount, done_on)
  values ('transfer', 'To EUR', 340, '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000c2', 100, current_date);
insert into public.entries (kind, status, title, amount, account_id, due_on) values ('in', 'planned', 'Atlas', 4200, '00000000-0000-0000-0000-0000000000c1', current_date + 3);
do $$ begin
  if (select balance from public.account_balances() where account_id = '00000000-0000-0000-0000-0000000000c1') <> 260 then raise exception 'bank balance wrong'; end if;
  if (select balance from public.account_balances() where account_id = '00000000-0000-0000-0000-0000000000c2') <> 100 then raise exception 'eur balance wrong'; end if;
end $$;

-- 4. Invoices: numbering, paid creates one income entry, the public link shows only sent ones.
do $$ declare n1 text; n2 text; q text; inv uuid; e1 uuid; e2 uuid; tok text; begin
  n1 := public.next_document_number('invoice'); n2 := public.next_document_number('invoice'); q := public.next_document_number('quote');
  if n1 !~ '^HB-\d{4}-001$' or n2 !~ '-002$' or q !~ '^HB-Q-' then raise exception 'numbers wrong: % % %', n1, n2, q; end if;
  insert into public.invoices (number, client, total, hat) values (n1, '{"name":"Atlas Studio"}', 4200, 'freelance') returning id, public_token into inv, tok;
  if public.get_public_invoice(tok) is not null then raise exception 'draft is public'; end if;
  update public.invoices set status = 'sent' where id = inv;
  if public.get_public_invoice(tok) ->> 'number' <> n1 then raise exception 'sent not public'; end if;
  e1 := public.mark_invoice_paid(inv, '00000000-0000-0000-0000-0000000000c1', current_date, 'transfer', 1);
  e2 := public.mark_invoice_paid(inv, '00000000-0000-0000-0000-0000000000c1', current_date, 'transfer', 1);
  if e1 <> e2 then raise exception 'paid twice'; end if;
  if (select balance from public.account_balances() where account_id = '00000000-0000-0000-0000-0000000000c1') <> 4460 then raise exception 'paid not counted'; end if;
end $$;
reset role;

-- 5. The authenticator app no longer gates anything (the 6-digit code and question do, check 14).
insert into auth.mfa_factors (user_id, status) values ('00000000-0000-0000-0000-00000000000a', 'verified');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a', 'aal1');
do $$ begin if (select count(*) from public.accounts) <> 2 then raise exception 'aal1 blocked'; end if; end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a', 'aal2');
do $$ begin if (select count(*) from public.accounts) <> 2 then raise exception 'aal2 blocked'; end if; end $$;
reset role;

-- 6. Signed out: nothing, except a public invoice by token.
set role anon;
do $$ begin
  begin perform count(*) from public.invoices; raise exception 'anon reads invoices';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- 7. Training: owner logs sets; the same set sent twice is stored once; a stranger sees nothing.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a', 'aal2');
do $$ declare s uuid; begin
  if (select count(*) from public.workouts) <> 3 then raise exception 'starter workouts missing'; end if;
  insert into public.sessions (name) values ('Push') returning id into s;
  insert into public.session_sets (id, session_id, ex, weight, reps) values ('00000000-0000-0000-0000-0000000000f1', s, 'Barbell_Squat', 80, 6)
    on conflict (id) do nothing;
  insert into public.session_sets (id, session_id, ex, weight, reps) values ('00000000-0000-0000-0000-0000000000f1', s, 'Barbell_Squat', 80, 6)
    on conflict (id) do nothing;
  if (select count(*) from public.session_sets) <> 1 then raise exception 'set stored twice'; end if;
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b', 'aal2');
do $$ begin if (select count(*) from public.sessions) <> 0 then raise exception 'stranger reads sessions'; end if; end $$;
reset role;

-- 8. Website form: a signed-out visitor adds one lead, can't read leads, and can't flood it.
set role anon;
do $$ begin
  perform public.submit_inquiry('Amira', 'amira@brand.example', '', 'Campaign', '10k', 'We need a spring film');
  perform public.submit_inquiry('Bot', 'bot@x.example', '', '', '', 'spam', 'filled');
  begin perform public.submit_inquiry('X', 'not-an-email', '', '', '', 'hi'); raise exception 'bad email accepted';
  exception when invalid_parameter_value then null; end;
  perform public.submit_inquiry('Amira', 'amira@brand.example', '', '', '', 'again');
  perform public.submit_inquiry('Amira', 'amira@brand.example', '', '', '', 'again');
  begin perform public.submit_inquiry('Amira', 'amira@brand.example', '', '', '', 'fourth'); raise exception 'flood allowed';
  exception when program_limit_exceeded then null; end;
  begin perform count(*) from public.leads; raise exception 'anon reads leads';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  if (select count(*) from public.leads where source = 'website') <> 3 then raise exception 'website leads wrong'; end if;
  if exists (select 1 from public.leads where name = 'Bot') then raise exception 'bot got in'; end if;
end $$;

-- 9. Mind: links are stored once per pair; suggestions find close meaning and skip what's linked or
--    turned down; the collision pairs notes months apart; a stranger sees nothing.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a', 'aal2');
do $$ declare n1 uuid; n2 uuid; n3 uuid; n4 uuid; c record; begin
  insert into public.notes (title, embedding, created_at) values ('Old boxers of Bab Jdid', array[1,0.1,0], now() - interval '9 months') returning id into n1;
  insert into public.notes (title, embedding) values ('Everyday people, not athletes', array[0.8,0.5,0]) returning id into n2;
  insert into public.notes (title, embedding, tags) values ('Studio by the sea', array[0,0,1], '{dream}') returning id into n3;
  insert into public.notes (title, tags) values ('Darkroom', '{dream}') returning id into n4;
  if (select count(*) from public.link_suggestions(n1)) <> 1 or (select id from public.link_suggestions(n1)) <> n2 then raise exception 'meaning suggestion wrong'; end if;
  if (select reason from public.link_suggestions(n1)) not like '%months apart%' then raise exception 'reason missing'; end if;
  if (select id from public.link_suggestions(n4)) <> n3 then raise exception 'tag suggestion wrong'; end if;
  select * into c from public.collision(current_date);
  if c.a is null or least(c.a, c.b) <> least(n1, n2) then raise exception 'no collision'; end if;
  perform public.link_note(n2, n1, 'linked');
  perform public.link_note(n1, n2, 'linked');
  if (select count(*) from public.note_links) <> 1 then raise exception 'link stored twice'; end if;
  if exists (select 1 from public.link_suggestions(n1)) then raise exception 'linked still suggested'; end if;
  if exists (select 1 from public.collision(current_date)) then raise exception 'linked still collides'; end if;
  update public.notes set title = 'Old boxers' where id = n1;
  if (select embedding from public.notes where id = n1) is not null then raise exception 'stale fingerprint kept'; end if;
  insert into public.checkins (day, mood, habits) values (current_date, 4, '{"s": 1}');
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b', 'aal2');
do $$ begin
  if (select count(*) from public.notes) + (select count(*) from public.checkins) <> 0 then raise exception 'stranger reads mind'; end if;
end $$;
reset role;

-- 10. Studio: sharing a page shows only it; a view link can't edit a board, an edit link can; turning
--     sharing off kills the link.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a', 'aal2');
create temp table t_share (kind text, id uuid, token text);
grant all on t_share to anon, authenticated;
do $$ declare p uuid; w uuid; begin
  insert into public.pages (title, blocks) values ('Treatment', '[{"id":"1","type":"text","text":"Hello"}]') returning id into p;
  insert into public.whiteboards (title) values ('Moodboard') returning id into w;
  insert into t_share values ('page', p, public.share_link('page', p, 'view')), ('board', w, public.share_link('board', w, 'view'));
  update public.whiteboards set elements = '[{"id":"a","version":2}]' where id = w;
  if (select rev from public.whiteboards where id = w) <> 2 then raise exception 'owner save did not bump rev'; end if;
end $$;
reset role;
set role anon;
do $$ declare tp text; tb text; begin
  select token into tp from t_share where kind = 'page'; select token into tb from t_share where kind = 'board';
  if public.get_shared_page(tp) ->> 'title' <> 'Treatment' then raise exception 'shared page hidden'; end if;
  if public.get_shared_page(repeat('0', 48)) is not null then raise exception 'wrong token opens a page'; end if;
  begin perform public.save_shared_board(tb, '[]', '{}'); raise exception 'view link edited';
  exception when insufficient_privilege then null; end;
  begin perform count(*) from public.pages; raise exception 'anon reads pages';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a', 'aal2');
do $$ declare w uuid; begin select id into w from t_share where kind = 'board'; perform public.share_link('board', w, 'edit'); end $$;
reset role;
set role anon;
do $$ declare tb text; begin
  select token into tb from t_share where kind = 'board';
  if public.save_shared_board(tb, '[{"id":"b","version":1}]', '{}') <> 3 then raise exception 'edit link failed'; end if;
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a', 'aal2');
do $$ declare p uuid; begin select id into p from t_share where kind = 'page'; perform public.share_link('page', p, 'off'); end $$;
reset role;
set role anon;
do $$ declare tp text; begin
  select token into tp from t_share where kind = 'page';
  if public.get_shared_page(tp) is not null then raise exception 'off link still opens'; end if;
end $$;
reset role;

-- 11. Body and vault: a stranger reads no vault rows or food log; S is marked sealed.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a', 'aal2');
do $$ begin
  insert into public.vault_meta (salt, kdf, check_value) values ('c2FsdHNhbHRzYWx0c2FsdA==', '{"alg":"argon2id"}', 'x');
  insert into public.vault_items (ciphertext) values ('opaque');
  insert into public.food_log (name, kcal) values ('Lablabi', 480);
  if (select count(*) from public.foods where source = 'starter') < 40 then raise exception 'starter foods missing'; end if;
  if not exists (select 1 from public.settings, jsonb_array_elements(habits) h where h ->> 'key' = 's' and (h ->> 'sealed')::boolean) then raise exception 'S not sealed'; end if;
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b', 'aal2');
do $$ begin
  if (select count(*) from public.vault_items) + (select count(*) from public.vault_meta) + (select count(*) from public.food_log) <> 0 then raise exception 'stranger reads vault or food'; end if;
end $$;
reset role;

-- 12. My foods: no fruit or vegetables left, Tunisian meals in three sizes, a near-duplicate name is
--     refused, saved meals are the owner's alone.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a', 'aal2');
do $$ begin
  if exists (select 1 from public.foods where name in ('Banana', 'Apple', 'Tomato', 'Cucumber', 'Salade mechouia', 'Mloukhia')) then raise exception 'fruit or veg left'; end if;
  if (select count(*) from public.foods where name like 'Makloub,%' or name like 'Malfouf,%' or name like 'Chapati,%') <> 9 then raise exception 'meal sizes missing'; end if;
  if not exists (select 1 from public.foods where name = 'Tomato sauce') or not exists (select 1 from public.foods where name = 'Potatoes, boiled') then raise exception 'exceptions missing'; end if;
  if (select servings -> 0 ->> 'g' from public.foods where name = 'Tuna in oil, drained')::numeric <> 112 then raise exception 'tuna can missing'; end if;
  begin insert into public.foods (name, kcal) values ('makloub ,  REGULAR', 1); raise exception 'duplicate allowed';
  exception when unique_violation then null; end;
  insert into public.meals (name, items) values ('Usual breakfast', '[{"name":"Oats","grams":50}]');
  if (select birth_year from public.nutrition_profile) <> 2004 or (select rate_kg_week from public.nutrition_profile) <> -0.5 then raise exception 'baseline not set'; end if;
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b', 'aal2');
do $$ begin if (select count(*) from public.meals) <> 0 then raise exception 'stranger reads meals'; end if; end $$;
reset role;

-- 13. Subscriptions: a recurring bill can be one, with a decide-by date; strangers see none.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a', 'aal2');
do $$ begin
  insert into public.recurring (title, amount, next_on, subscription, cancel_by) values ('Music', 12.9, current_date, true, current_date + 5);
  if (select count(*) from public.recurring where subscription and cancel_by is not null) < 1 then raise exception 'subscription not kept'; end if;
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b', 'aal2');
do $$ begin if (select count(*) from public.recurring) <> 0 then raise exception 'stranger reads subscriptions'; end if; end $$;
reset role;

-- 14. The 6-digit code and the question. Before they're set, the signed-in owner works as before. Once
--     set, only a device holding a token gets rows; wrong answers count, five lock it.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b', 'aal1');
do $$ begin
  begin perform public.set_lock('123456', 'Where?', 'x', 'stranger'); raise exception 'stranger set the lock';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a', 'aal1');
create temp table tok (t text);
grant all on tok to authenticated;
do $$ declare t text; begin
  t := public.set_lock('482913', 'Where did I study my 2ème primaire year?', 'École Ibn Khaldoun', 'MacBook');
  if t is null or length(t) <> 64 then raise exception 'no device token'; end if;
  insert into tok values (t);
end $$;
-- No header: nothing.
do $$ begin
  perform set_config('request.headers', '{}', false);
  if (select count(*) from public.accounts) <> 0 then raise exception 'untrusted device reads rows'; end if;
  if (select (public.lock_status() ->> 'trusted')::boolean) then raise exception 'untrusted reported trusted'; end if;
  begin insert into public.links (name, url) values ('x', 'https://x.tn'); raise exception 'untrusted device wrote';
  exception when insufficient_privilege then null; end;
end $$;
-- With the token: rows come back.
do $$ begin
  perform set_config('request.headers', json_build_object('x-hq-device', (select t from tok))::text, false);
  if (select count(*) from public.accounts) = 0 then raise exception 'trusted device sees nothing'; end if;
  if (select count(*) from public.links) <> 8 then raise exception 'links not seeded'; end if;
  if (select count(*) from public.my_devices()) <> 1 then raise exception 'device list'; end if;
end $$;
-- A new device: wrong code, wrong answer, then right (answer spelled differently).
do $$ declare t text; begin
  perform set_config('request.headers', '{}', false);
  if public.unlock_device('000000', 'École Ibn Khaldoun', 'Phone') is not null then raise exception 'wrong pin accepted'; end if;
  if public.unlock_device('482913', 'somewhere else', 'Phone') is not null then raise exception 'wrong answer accepted'; end if;
  t := public.unlock_device('482913', '  ecole ibn-khaldoun ', 'Phone');
  if t is null then raise exception 'right answer refused'; end if;
  perform set_config('request.headers', json_build_object('x-hq-device', t)::text, false);
  if (select count(*) from public.accounts) = 0 then raise exception 'new device sees nothing'; end if;
end $$;
-- Five wrong tries lock it, even for the right code.
do $$ begin
  perform set_config('request.headers', '{}', false);
  for i in 1..5 loop perform public.unlock_device('111111', 'x', 'Thief'); end loop;
  begin perform public.unlock_device('482913', 'Ecole Ibn Khaldoun', 'Thief'); raise exception 'not locked';
  exception when others then if sqlerrm not like 'locked_until%' then raise; end if; end;
end $$;
-- Wafacash is a payment method now; icons fit.
do $$ begin
  perform set_config('request.headers', json_build_object('x-hq-device', (select t from tok))::text, false);
  insert into public.entries (kind, title, amount, done_on, method) values ('in', 'Wafacash from Paris', 300, current_date, 'wafacash');
  insert into public.ventures (name, answers) values ('Rental studio', '{"problem": "No good small studio in Tunis"}');
  insert into public.wishes (title, price) values ('Lens', 2400);
  insert into public.media (kind, title) values ('movie', 'Stalker');
end $$;
reset role;

-- 15. To-do and reminders: the owner's tasks only; a due reminder is taken once; push subscriptions private.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a', 'aal1');
do $$ begin
  perform set_config('request.headers', json_build_object('x-hq-device', (select t from tok))::text, false);
  insert into public.tasks (title, kind, day, at, remind) values
    ('Call Sami', 'event', (now() at time zone 'Africa/Tunis')::date, ((now() at time zone 'Africa/Tunis') + interval '5 minutes')::time, 10),
    ('Later thing', 'task', (now() at time zone 'Africa/Tunis')::date + 3, null, 0),
    ('No reminder', 'task', (now() at time zone 'Africa/Tunis')::date, null, null);
  insert into public.push_subscriptions (endpoint, p256dh, auth) values ('https://push.example/abc', 'k', 'a');
  begin perform public.take_due_reminders(); raise exception 'owner can call sender';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ declare n int; begin
  select count(*) into n from public.take_due_reminders();
  if n <> 1 then raise exception 'expected 1 due reminder, got %', n; end if;
  select count(*) into n from public.take_due_reminders();
  if n <> 0 then raise exception 'reminder sent twice'; end if;
  update public.tasks set at = at + interval '1 minute' where title = 'Call Sami';
  select count(*) into n from public.take_due_reminders();
  if n <> 1 then raise exception 'moved task did not re-arm'; end if;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b', 'aal1');
do $$ begin
  if (select count(*) from public.tasks) <> 0 or (select count(*) from public.push_subscriptions) <> 0 then raise exception 'stranger sees tasks'; end if;
end $$;
reset role;

-- 16. HQ 10: problems and section use are the owner's only; alerts and link counters are server-only;
-- shared links expire; quiet hours hold reminders back; wrong codes raise an alert.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a', 'aal1');
do $$ begin
  perform set_config('request.headers', json_build_object('x-hq-device', (select t from tok))::text, false);
  insert into public.problems (place, message) values ('Saving', 'boom');
  perform public.note_use('money'); perform public.note_use('money');
  if (select opens from public.section_use where section = 'money') <> 2 then raise exception 'use not counted'; end if;
  begin perform 1 from public.alerts; raise exception 'owner reads alerts table directly';
  exception when insufficient_privilege then null; end;
  insert into public.whiteboards (title) values ('Shared board');
  perform public.share_link('board', (select id from public.whiteboards where title = 'Shared board'), 'view', 30);
  if (select share_until from public.whiteboards where title = 'Shared board') is null then raise exception 'no expiry set'; end if;
end $$;
reset role;
do $$ declare tok text; n int; begin
  select share_token into tok from public.whiteboards where title = 'Shared board';
  if public.get_shared_board(tok) is null then raise exception 'fresh link does not open'; end if;
  update public.whiteboards set share_until = now() - interval '1 minute' where title = 'Shared board';
  if public.get_shared_board(tok) is not null then raise exception 'expired link still opens'; end if;
  select count(*) into n from public.alerts where title = 'HQ locked itself';
  if n < 1 then raise exception 'lockout raised no alert'; end if;
  select count(*) into n from public.take_alerts();
  if n < 1 then raise exception 'alerts not taken'; end if;
  select count(*) into n from public.take_alerts();
  if n <> 0 then raise exception 'alert sent twice'; end if;
  -- Quiet all day: nothing goes out.
  update public.settings set notify = notify || '{"quiet": {"from": 0, "to": 23}}' where id;
  update public.tasks set at = ((now() at time zone 'Africa/Tunis') + interval '2 minutes')::time, notified_at = null where title = 'Call Sami';
  select count(*) into n from public.take_due_reminders();
  if extract(hour from now() at time zone 'Africa/Tunis') < 23 and n <> 0 then raise exception 'quiet hours ignored'; end if;
  update public.settings set notify = notify - 'quiet' where id;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b', 'aal1');
do $$ begin
  if (select count(*) from public.problems) <> 0 or (select count(*) from public.section_use) <> 0 then raise exception 'stranger sees problems'; end if;
end $$;
reset role;
