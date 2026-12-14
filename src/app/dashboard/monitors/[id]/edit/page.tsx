import Link from "next/link";
import { notFound } from "next/navigation";
import { updateMonitorAction } from "@/app/dashboard/actions";
import { DeleteMonitorButton } from "@/components/delete-monitor-button";
import { MonitorForm } from "@/components/monitor-form";
import { createClient } from "@/lib/supabase/server";
import { isValidUuid } from "@/lib/validation/monitor";
import type { Monitor } from "@/types/database";

interface EditMonitorPageProps {
  params: Promise<{ id: string }>;
}

export default async function EditMonitorPage({ params }: EditMonitorPageProps) {
  const { id } = await params;

  if (!isValidUuid(id)) {
    notFound();
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return null;
  }

  const { data, error } = await supabase
    .from("monitors")
    .select("*")
    .eq("id", id)
    .eq("user_id", user.id)
    .single();

  if (error || !data) {
    notFound();
  }

  const monitor = data as Monitor;
  const boundUpdateAction = updateMonitorAction.bind(null, monitor.id);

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
          Edit monitor
        </h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Update settings or delete this monitor.
        </p>
      </div>

      <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm sm:p-8 dark:border-zinc-800 dark:bg-zinc-900">
        <MonitorForm
          mode="edit"
          action={boundUpdateAction}
          defaultValues={{
            name: monitor.name,
            url: monitor.url,
            interval_minutes: monitor.interval_minutes,
          }}
        />
      </div>

      <section className="rounded-2xl border border-red-200 bg-red-50/60 p-6 dark:border-red-900/50 dark:bg-red-950/20">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-red-900 dark:text-red-200">
              Danger zone
            </h2>
            <p className="mt-1 text-xs text-red-700 dark:text-red-300">
              Permanently remove this monitor and all recorded check history.
            </p>
          </div>
          <DeleteMonitorButton
            monitorId={monitor.id}
            monitorName={monitor.name}
            redirectOnDelete
            variant="danger-panel"
          />
        </div>
      </section>
    </div>
  );
}
