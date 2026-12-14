import Link from "next/link";
import { createMonitorAction } from "@/app/dashboard/actions";
import { MonitorForm } from "@/components/monitor-form";
import { createClient } from "@/lib/supabase/server";
import { MAX_MONITORS_PER_USER } from "@/lib/validation/monitor";

export default async function NewMonitorPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return null;
  }

  const { count } = await supabase
    .from("monitors")
    .select("*", { count: "exact", head: true })
    .eq("user_id", user.id);

  const atLimit = (count ?? 0) >= MAX_MONITORS_PER_USER;

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <div>
        <Link
          href="/dashboard"
          className="text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
        >
          ← Back to monitors
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          Add monitor
        </h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Configure an endpoint to check on a recurring schedule.
        </p>
      </div>

      {atLimit ? (
        <div
          role="alert"
          className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200"
        >
          <h2 className="font-semibold">Monitor limit reached</h2>
          <p className="mt-1">
            You already have {MAX_MONITORS_PER_USER} monitors (the maximum
            allowed per account). Delete an existing monitor to add a new one.
          </p>
          <Link
            href="/dashboard"
            className="mt-4 inline-flex rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
          >
            Back to dashboard
          </Link>
        </div>
      ) : (
        <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm sm:p-8 dark:border-zinc-800 dark:bg-zinc-900">
          <MonitorForm mode="create" action={createMonitorAction} />
        </div>
      )}
    </div>
  );
}
