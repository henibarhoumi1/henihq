-- Supabase's security check: extensions belong outside the public schema. pg_net can't be moved, so it is
-- reinstalled in "extensions". Its functions stay in the "net" schema, so the notification job keeps working.
-- Supabase-only (skipped by the local tests, like the job itself).
drop extension if exists pg_net;
create extension pg_net schema extensions;
