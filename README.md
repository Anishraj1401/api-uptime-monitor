# API Uptime Monitor

A full-stack SaaS application for monitoring HTTP/HTTPS API endpoints, tracking response times and uptime percentages, and sending automated downtime and recovery email alerts.

**Live Demo:** [https://api-uptime-monitor-psi.vercel.app/](https://api-uptime-monitor-psi.vercel.app/)

---

## Screenshots

> Add screenshots of your live app under `docs/screenshots/` and update the paths below.

| Landing Page | Dashboard | Monitor Detail & Chart |
| :---: | :---: | :---: |
| ![Landing Page](docs/screenshots/landing.png) | ![Dashboard](docs/screenshots/dashboard.png) | ![Monitor Detail](docs/screenshots/monitor-detail.png) |

---

## Features

- **Authentication & Route Protection:** Email signup, login, email confirmation (`/auth/confirm`), and logout with Supabase Auth (`@supabase/ssr`) and Next.js 16 `proxy.ts` + server-side `getUser()` guards.
- **Monitor Management:** Responsive dashboard (mobile cards + desktop table) to add, edit, and delete up to 10 monitors per account, enforced in both Server Actions and a Postgres `BEFORE INSERT` trigger (`pg_advisory_xact_lock`).
- **Scheduled Parallel Checks:** `pg_cron` triggers `pg_net` every minute to invoke the `check-monitors` Supabase Edge Function, which claims due monitors atomically (`FOR UPDATE SKIP LOCKED`) and checks them in parallel with a 10-second timeout.
- **SSRF Protection:** Blocks `localhost`, `.local`/`.internal`/`.arpa` hostnames, and private, loopback, link-local, CGNAT, and IPv4-mapped IPv6 ranges after DNS lookup and on every manual redirect hop (up to 5 hops).
- **Atomic Incidents & Email Alerts:** Opens an incident after 3 consecutive failed checks, resolves it on the next successful check, and sends one down email and one recovery email via Resend—protected against duplicate alerts with row locks and a unique partial index.
- **Charts, Uptime % & Retention:** Monitor detail view with a Recharts 24-hour response-time chart, exact 24h and 7d uptime percentages, average latency, incident history, recent checks table, and a daily `pg_cron` job deleting checks older than 30 days.
- **Automated CI:** GitHub Actions workflow running ESLint, `next typegen` + TypeScript typecheck, and Vitest unit tests on every push and pull request.

---

## Architecture

```mermaid
flowchart LR
  User["User Browser"] -->|"HTTPS"| NextApp["Next.js App Router (Vercel)"]
  NextApp -->|"Supabase SSR (Auth + RLS)"| Postgres["Supabase Postgres"]
  Cron["pg_cron (* * * * *) + pg_net + Vault"] -->|"POST + x-cron-secret"| EdgeFn["check-monitors Edge Function (Deno)"]
  EdgeFn -->|"GET (manual redirects, DNS SSRF check, 10s timeout)"| Targets["Monitored API Endpoints"]
  EdgeFn -->|"record_monitor_check_and_transition RPC"| Postgres
  EdgeFn -->|"Down / Recovery Emails"| Resend["Resend API"]
  DailyCron["pg_cron (0 3 * * *)"] -->|"cleanup_old_checks(30)"| Postgres
```

---

## Tech Stack

- **Frontend & Server Actions:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, Recharts
- **Backend & Database:** Supabase (Auth, Postgres with Row-Level Security, Vault, `pg_cron`, `pg_net`, Edge Functions)
- **Email Alerts:** Resend HTTP API
- **Testing & CI:** Vitest, ESLint, GitHub Actions
- **Hosting:** Vercel

---

## Local & Cloud Setup

### Prerequisites

- Node.js 22+ and npm
- Accounts on [Supabase](https://supabase.com), [Resend](https://resend.com), [GitHub](https://github.com), and [Vercel](https://vercel.com)

### 1. Clone and Install Dependencies

```bash
git clone https://github.com/Anishraj1401/api-uptime-monitor.git
cd api-uptime-monitor
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env.local` and fill in your Supabase project values:

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-or-publishable-key
```

> Never prefix `SUPABASE_SERVICE_ROLE_KEY` or `RESEND_API_KEY` with `NEXT_PUBLIC_`. They belong only in Supabase Edge Function secrets.

### 3. Apply Database Migrations

In **Supabase Dashboard → Database → Extensions**, enable **`pg_cron`** and **`pg_net`**.

Then open **Supabase Dashboard → SQL Editor** and run the migration files in order:

1. `supabase/migrations/20261214000001_initial_schema.sql` (tables, indexes, grants, RLS policies)
2. `supabase/migrations/20261214000002_monitor_limit.sql` (10-monitor-per-user trigger)
3. `supabase/migrations/20261214000003_cron_checker.sql` (`claim_due_monitors` RPC)
4. `supabase/migrations/20261214000004_incident_transition.sql` (`record_monitor_check_and_transition` RPC)
5. `supabase/migrations/20261214000005_cleanup_old_checks.sql` (daily 30-day retention cleanup job)

In **Authentication → URL Configuration**, add `http://localhost:3000/auth/confirm` and `https://api-uptime-monitor-psi.vercel.app/auth/confirm` to **Redirect URLs**.

### 4. Deploy the `check-monitors` Edge Function & Cron Job

1. In **Supabase Dashboard → Edge Functions → Secrets**, add:
   - `CRON_SECRET` (a strong random secret string)
   - `RESEND_API_KEY` (your Resend API key)
   - `RESEND_FROM_EMAIL` *(optional; defaults to `API Uptime Monitor <onboarding@resend.dev>` for testing with your own Resend email, or use a verified domain in production)*
2. Deploy `supabase/functions/check-monitors/index.ts` as **`check-monitors`** (via Supabase CLI or Dashboard Editor) and turn **OFF** *"Verify JWT with legacy secret"* so only callers with `x-cron-secret` can invoke it.
3. Open `supabase/setup_cron.sql`, replace `<YOUR_PROJECT_URL>` and `<YOUR_CRON_SECRET>` with your values, and run it in **SQL Editor**.

### 5. Run Locally

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### 6. Run Lint, Typecheck, Tests & Build

```bash
npm run lint
npx next typegen && npx tsc --noEmit
npm test
npm run build
```

---

## What I Learned

- **RLS policies still require table-level `GRANT`s:** Enabling Row-Level Security restricts rows, not table privileges—explicit `GRANT`s for `authenticated` and `REVOKE ALL` from `anon` are both needed.
- **Defending against SSRF takes more than a URL regex:** Blocking `localhost` strings isn't enough; checking resolved DNS records (IPv4 + IPv6, including IPv4-mapped `::ffff:` addresses) and disabling automatic redirects (`redirect: "manual"`) to re-validate every redirect hop closes common bypasses.
- **Preventing duplicate alerts under overlapping cron runs:** Combining `FOR UPDATE SKIP LOCKED` when claiming due monitors with a row-locked transition RPC and a partial unique index (`WHERE resolved_at IS NULL`) guarantees at most one down/recovery notification per incident.
- **Next.js 16 App Router specifics:** Using `src/proxy.ts` instead of deprecated `middleware.ts`, keeping `supabase.auth.getUser()` for server verification, and running `next typegen` in CI before `tsc --noEmit`.
