-- Fires the notification sender every minute. The key is read from the private table at run time,
-- and the notify function creates its own keys on first run, so no secret is stored in this repo.
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('hq-notify', '* * * * *', $job$
  select net.http_post(
    url := 'https://fbkocnopyalltlluddvv.supabase.co/functions/v1/notify',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', coalesce((select cron_key from public.notify_keys where id = 1), '')),
    body := '{}'::jsonb)
$job$);
