-- Step 7: Daily job to delete checks older than 30 days

create extension if not exists pg_cron;

create or replace function public.cleanup_old_checks(p_retention_days integer default 30)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted integer;
begin
  delete from public.checks
  where checked_at < now() - make_interval(days => greatest(1, p_retention_days));

  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke all on function public.cleanup_old_checks(integer) from public, anon, authenticated;
grant execute on function public.cleanup_old_checks(integer) to service_role;

do $$
begin
  perform cron.unschedule('cleanup-old-checks-daily');
exception
  when others then null;
end $$;

-- Run every day at 03:00 UTC
select cron.schedule(
  'cleanup-old-checks-daily',
  '0 3 * * *',
  $$select public.cleanup_old_checks(30);$$
);
