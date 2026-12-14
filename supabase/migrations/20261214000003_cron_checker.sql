-- Step 5: Enable pg_cron & pg_net and add atomic due-monitor claiming RPC

create extension if not exists pg_cron with schema extensions;
create extension if not exists pg_net with schema extensions;

-- Atomically claims due monitors using FOR UPDATE SKIP LOCKED and updates
-- last_checked_at immediately so overlapping scheduler runs cannot pick up
-- the same monitor twice.
create or replace function public.claim_due_monitors(p_limit integer default 50)
returns setof public.monitors
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  with due as (
    select m.id
    from public.monitors m
    where m.last_checked_at is null
       or m.last_checked_at <= now() - make_interval(mins => m.interval_minutes) + interval '10 seconds'
    order by m.last_checked_at nulls first
    limit greatest(1, least(p_limit, 200))
    for update skip locked
  )
  update public.monitors m
  set last_checked_at = now()
  from due
  where m.id = due.id
  returning m.*;
end;
$$;

-- Restrict RPC execution strictly to service_role (never anon or authenticated)
revoke all on function public.claim_due_monitors(integer) from public, anon, authenticated;
grant execute on function public.claim_due_monitors(integer) to service_role;
