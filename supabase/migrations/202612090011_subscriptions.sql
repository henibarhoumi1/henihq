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
