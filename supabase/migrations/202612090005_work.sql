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
