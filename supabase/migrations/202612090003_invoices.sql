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
