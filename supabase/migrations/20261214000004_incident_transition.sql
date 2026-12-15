-- Step 6: Atomic check recording + incident open/resolve transition
-- Opens an incident after 3 consecutive failures, resolves on next success,
-- and prevents duplicate transitions if two runs overlap.

create or replace function public.record_monitor_check_and_transition(
  p_monitor_id uuid,
  p_status_code integer,
  p_response_ms integer,
  p_ok boolean,
  p_error text,
  p_checked_at timestamptz default now()
)
returns table (
  action text,
  incident_id uuid,
  started_at timestamptz,
  resolved_at timestamptz,
  consecutive_failures integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_monitor public.monitors%rowtype;
  v_open_incident_id uuid;
  v_open_started_at timestamptz;
  v_next_failures integer;
  v_new_incident_id uuid;
  v_new_started_at timestamptz;
  v_resolved_at timestamptz;
begin
  -- Lock the monitor row so overlapping runs serialize per monitor
  select *
  into v_monitor
  from public.monitors m
  where m.id = p_monitor_id
  for update;

  if not found then
    return query select 'none'::text, null::uuid, null::timestamptz, null::timestamptz, 0;
    return;
  end if;

  insert into public.checks (monitor_id, status_code, response_ms, ok, error, checked_at)
  values (p_monitor_id, p_status_code, p_response_ms, p_ok, p_error, p_checked_at);

  select i.id, i.started_at
  into v_open_incident_id, v_open_started_at
  from public.incidents i
  where i.monitor_id = p_monitor_id
    and i.resolved_at is null
  limit 1
  for update;

  if p_ok then
    update public.monitors
    set status = 'up',
        consecutive_failures = 0,
        last_checked_at = p_checked_at
    where id = p_monitor_id;

    if v_open_incident_id is not null then
      update public.incidents
      set resolved_at = p_checked_at
      where id = v_open_incident_id
        and resolved_at is null
      returning incidents.resolved_at into v_resolved_at;

      if found then
        return query
        select 'resolved'::text, v_open_incident_id, v_open_started_at, v_resolved_at, 0;
        return;
      end if;
    end if;

    return query select 'none'::text, null::uuid, null::timestamptz, null::timestamptz, 0;
    return;
  end if;

  -- Check failed
  v_next_failures := v_monitor.consecutive_failures + 1;

  update public.monitors
  set status = 'down',
      consecutive_failures = v_next_failures,
      last_checked_at = p_checked_at
  where id = p_monitor_id;

  if v_next_failures >= 3 and v_open_incident_id is null then
    insert into public.incidents (monitor_id, started_at)
    values (p_monitor_id, p_checked_at)
    on conflict (monitor_id) where resolved_at is null do nothing
    returning incidents.id, incidents.started_at into v_new_incident_id, v_new_started_at;

    if v_new_incident_id is not null then
      return query
      select 'opened'::text, v_new_incident_id, v_new_started_at, null::timestamptz, v_next_failures;
      return;
    end if;
  end if;

  return query select 'none'::text, null::uuid, null::timestamptz, null::timestamptz, v_next_failures;
end;
$$;

revoke all on function public.record_monitor_check_and_transition(uuid, integer, integer, boolean, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.record_monitor_check_and_transition(uuid, integer, integer, boolean, text, timestamptz)
  to service_role;
