-- Wafacash, Western Union and PayPal as payment methods.
alter table public.entries drop constraint if exists entries_method_check;
alter table public.entries add constraint entries_method_check
  check (method in ('', 'cash', 'transfer', 'card', 'cheque', 'd17', 'flouci', 'konnect', 'wafacash', 'western_union', 'paypal', 'other'));
