-- Step 2 RLS Verification Script
-- Before running:
-- 1. Ensure you have run the latest 20261214000001_initial_schema.sql (including GRANTs).
-- 2. Create two test users in Supabase Dashboard -> Authentication -> Users.
-- 3. Replace <USER_A_UUID> and <USER_B_UUID> on the last line with their real UUIDs.
-- 4. Run this script in Supabase Dashboard -> SQL Editor.
-- It creates a temporary session-only function, tests both accounts, cleans up, and displays all results.

create or replace function pg_temp.test_rls(user_a uuid, user_b uuid)
returns table (
  acting_as text,
  table_name text,
  visible_monitor_name text,
  owner_id uuid
)
language plpgsql
as $$
declare
  orig_role text := current_user;
  mon_a uuid;
  mon_b uuid;
  updated_rows integer;
begin
  insert into public.monitors (user_id, name, url, interval_minutes, status)
  values (user_a, 'User A API', 'https://example.com/a', 5, 'up')
  returning id into mon_a;

  insert into public.monitors (user_id, name, url, interval_minutes, status)
  values (user_b, 'User B API', 'https://example.com/b', 5, 'down')
  returning id into mon_b;

  insert into public.checks (monitor_id, status_code, response_ms, ok)
  values (mon_a, 200, 120, true), (mon_b, 500, 300, false);

  insert into public.incidents (monitor_id)
  values (mon_a), (mon_b);

  -- Impersonate User A
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', user_a::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', user_a, 'role', 'authenticated')::text, true);

  return query select 'User A'::text, 'monitors'::text, m.name, m.user_id from public.monitors m;
  return query select 'User A'::text, 'checks'::text, m.name, m.user_id from public.checks c join public.monitors m on m.id = c.monitor_id;
  return query select 'User A'::text, 'incidents'::text, m.name, m.user_id from public.incidents i join public.monitors m on m.id = i.monitor_id;

  -- Impersonate User B
  perform set_config('request.jwt.claim.sub', user_b::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', user_b, 'role', 'authenticated')::text, true);

  return query select 'User B'::text, 'monitors'::text, m.name, m.user_id from public.monitors m;
  return query select 'User B'::text, 'checks'::text, m.name, m.user_id from public.checks c join public.monitors m on m.id = c.monitor_id;
  return query select 'User B'::text, 'incidents'::text, m.name, m.user_id from public.incidents i join public.monitors m on m.id = i.monitor_id;

  -- Attempt cross-user update while acting as User B (must affect 0 rows)
  update public.monitors set name = 'Hacked by User B' where id = mon_a;
  get diagnostics updated_rows = row_count;
  return query select 'User B cross-update attempt'::text, 'monitors'::text, ('rows updated: ' || updated_rows)::text, null::uuid;

  -- Restore original role and clean up test rows (cascade deletes checks & incidents)
  perform set_config('role', orig_role, true);
  delete from public.monitors where id in (mon_a, mon_b);
end;
$$;

select * from pg_temp.test_rls('<USER_A_UUID>', '<USER_B_UUID>');
