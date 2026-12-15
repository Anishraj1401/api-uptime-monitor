-- Step 4: Enforce the 10-monitor limit per user atomically at the database level

create or replace function public.enforce_monitor_limit()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  current_count integer;
begin
  -- Serialize concurrent inserts for the same user inside the transaction
  perform pg_advisory_xact_lock(hashtext(new.user_id::text));

  select count(*)
  into current_count
  from public.monitors
  where user_id = new.user_id;

  if current_count >= 10 then
    raise exception 'Monitor limit of 10 per user exceeded'
      using errcode = 'P0001';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_monitor_limit on public.monitors;

create trigger trg_enforce_monitor_limit
  before insert on public.monitors
  for each row
  execute function public.enforce_monitor_limit();
