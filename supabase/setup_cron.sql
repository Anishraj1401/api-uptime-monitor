-- Step 5: One-time Supabase Cron setup (run in Supabase SQL Editor, do NOT put real secrets in Git)
-- Replace <YOUR_CRON_SECRET> with a strong random secret (same value you set in Edge Function Secrets as CRON_SECRET).
-- Replace <YOUR_PROJECT_URL> with your Supabase URL, e.g. https://dbyvghvowkizyffkacfm.supabase.co

-- 1. Store project_url and cron_secret in Supabase Vault (only postgres/admin can read)
select vault.create_secret('<YOUR_PROJECT_URL>', 'project_url');
select vault.create_secret('<YOUR_CRON_SECRET>', 'cron_secret');

-- 2. Schedule the checker Edge Function to run every minute
select cron.schedule(
  'check-monitors-every-minute',
  '* * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/check-monitors',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    body := '{}'::jsonb
  ) as request_id;
  $$
);
