import Link from "next/link";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";

async function SupabaseStatusBadge() {
  const hasSupabaseEnv = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );

  let supabaseStatus = "Not configured (.env.local / Vercel env vars missing)";

  if (hasSupabaseEnv) {
    try {
      const supabase = await createClient();
      const { error } = await supabase.auth.getUser();
      // An unauthenticated visitor returns "Auth session missing!" which still confirms connectivity.
      supabaseStatus =
        !error || error.message.toLowerCase().includes("session missing")
          ? "Connected"
          : `Connection error: ${error.message}`;
    } catch (err) {
      supabaseStatus =
        err instanceof Error ? `Connection error: ${err.message}` : "Error";
    }
  }

  return (
    <span
      className={
        supabaseStatus === "Connected"
          ? "font-medium text-emerald-600 dark:text-emerald-400"
          : "font-medium text-amber-600 dark:text-amber-400"
      }
    >
      {supabaseStatus}
    </span>
  );
}

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center p-6">
      <div className="w-full max-w-lg rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <span className="inline-flex items-center rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
          API Uptime Monitor
        </span>
        <h1 className="mt-4 text-2xl font-semibold tracking-tight">
          Monitor your APIs with confidence
        </h1>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
          Scheduled health checks, response-time tracking, and instant
          downtime alerts.
        </p>

        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            href="/signup"
            className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            Sign up
          </Link>
          <Link
            href="/login"
            className="rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            Log in
          </Link>
          <Link
            href="/dashboard"
            className="rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            Dashboard
          </Link>
        </div>

        <div className="mt-6 rounded-xl border border-zinc-200 bg-zinc-50 p-4 text-sm dark:border-zinc-800 dark:bg-zinc-950">
          <div className="flex items-center justify-between gap-4">
            <span className="font-medium text-zinc-700 dark:text-zinc-300">
              Supabase Status
            </span>
            <Suspense
              fallback={
                <span className="text-zinc-500 dark:text-zinc-400">
                  Checking...
                </span>
              }
            >
              <SupabaseStatusBadge />
            </Suspense>
          </div>
        </div>
      </div>
    </main>
  );
}
