-- Step 2: Initial schema, foreign keys, cascade deletes, indexes, and RLS policies

-- 1. Tables
create table if not exists public.monitors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 100),
  url text not null check (char_length(trim(url)) between 1 and 2048),
  interval_minutes integer not null default 5 check (interval_minutes between 1 and 1440),
  status text not null default 'pending' check (status in ('pending', 'up', 'down')),
  consecutive_failures integer not null default 0 check (consecutive_failures >= 0),
  last_checked_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.checks (
  id uuid primary key default gen_random_uuid(),
  monitor_id uuid not null references public.monitors(id) on delete cascade,
  status_code integer,
  response_ms integer check (response_ms is null or response_ms >= 0),
  ok boolean not null,
  error text,
  checked_at timestamptz not null default now()
);

create table if not exists public.incidents (
  id uuid primary key default gen_random_uuid(),
  monitor_id uuid not null references public.monitors(id) on delete cascade,
  started_at timestamptz not null default now(),
  resolved_at timestamptz check (resolved_at is null or resolved_at >= started_at)
);

-- 2. Indexes
create index if not exists idx_monitors_user_id
  on public.monitors (user_id);

create index if not exists idx_monitors_last_checked_at
  on public.monitors (last_checked_at nulls first);

create index if not exists idx_checks_monitor_checked_at
  on public.checks (monitor_id, checked_at desc);

create index if not exists idx_checks_checked_at
  on public.checks (checked_at);

create index if not exists idx_incidents_monitor_started_at
  on public.incidents (monitor_id, started_at desc);

-- Guarantees at most one open (unresolved) incident per monitor even if runs overlap
create unique index if not exists idx_incidents_one_open_per_monitor
  on public.incidents (monitor_id)
  where resolved_at is null;

-- 3. Table Privileges & Row-Level Security (RLS)
-- Ensure authenticated users have table-level privileges (RLS still restricts rows)
-- while anon has no direct access and service_role retains full access.
revoke all on public.monitors, public.checks, public.incidents from anon;
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on public.monitors to authenticated;
grant select on public.checks, public.incidents to authenticated;
grant all privileges on public.monitors, public.checks, public.incidents to service_role;

alter table public.monitors enable row level security;
alter table public.checks enable row level security;
alter table public.incidents enable row level security;

-- monitors: authenticated users can only view/create/update/delete their own rows
create policy "monitors_select_own"
  on public.monitors
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "monitors_insert_own"
  on public.monitors
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "monitors_update_own"
  on public.monitors
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "monitors_delete_own"
  on public.monitors
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- checks: users can only read checks belonging to their own monitors.
-- Writes are performed by the background Edge Function using service_role (bypasses RLS).
create policy "checks_select_own"
  on public.checks
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.monitors m
      where m.id = checks.monitor_id
        and m.user_id = (select auth.uid())
    )
  );

-- incidents: users can only read incidents belonging to their own monitors.
-- Writes are performed by the background Edge Function using service_role (bypasses RLS).
create policy "incidents_select_own"
  on public.incidents
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.monitors m
      where m.id = incidents.monitor_id
        and m.user_id = (select auth.uid())
    )
  );
