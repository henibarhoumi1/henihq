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

-- 5. Once a factor is enrolled, aal1 sessions see nothing.
insert into auth.mfa_factors (user_id, status) values ('00000000-0000-0000-0000-00000000000a', 'verified');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a', 'aal1');
do $$ begin if (select count(*) from public.accounts) <> 0 then raise exception 'aal1 reads after enrolment'; end if; end $$;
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
