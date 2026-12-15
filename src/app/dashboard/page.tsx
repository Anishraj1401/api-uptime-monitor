import Link from "next/link";
import { DeleteMonitorButton } from "@/components/delete-monitor-button";
import { StatusBadge } from "@/components/status-badge";
import { createClient } from "@/lib/supabase/server";
import { MAX_MONITORS_PER_USER } from "@/lib/validation/monitor";
import type { Monitor } from "@/types/database";

function formatLastChecked(timestamp: string | null): string {
  if (!timestamp) return "Not checked yet";
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "Unknown";
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default async function DashboardPage() {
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
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  if (error) {
    return (
      <div
        role="alert"
        className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
      >
        <h2 className="text-base font-semibold">Failed to load monitors</h2>
        <p className="mt-1">{error.message}</p>
        <Link
          href="/dashboard"
          className="mt-4 inline-flex rounded-lg border border-red-300 px-3 py-1.5 text-xs font-medium hover:bg-red-100 dark:border-red-800 dark:hover:bg-red-900/40"
        >
          Retry
        </Link>
      </div>
    );
  }

  const monitors = (data ?? []) as Monitor[];
  const atLimit = monitors.length >= MAX_MONITORS_PER_USER;

  return (
    <div className="space-y-6">
      {/* Header row */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight">Monitors</h1>
            <span className="rounded-full bg-zinc-200/80 px-2.5 py-0.5 text-xs font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
              {monitors.length} / {MAX_MONITORS_PER_USER}
            </span>
          </div>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            Track HTTP/HTTPS endpoints and receive alerts when they go down.
          </p>
        </div>

        {atLimit ? (
          <span className="inline-flex items-center justify-center rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-medium text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300">
            Limit reached ({MAX_MONITORS_PER_USER}/{MAX_MONITORS_PER_USER})
          </span>
        ) : (
          <Link
            href="/dashboard/monitors/new"
            className="inline-flex items-center justify-center rounded-lg bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            + Add monitor
          </Link>
        )}
      </div>

      {/* Empty state */}
      {monitors.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-300 bg-white p-10 text-center dark:border-zinc-700 dark:bg-zinc-900">
          <h2 className="text-lg font-semibold tracking-tight">
            No monitors yet
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-zinc-600 dark:text-zinc-400">
            Add your first API endpoint URL to start monitoring uptime and
            response times. You can add up to {MAX_MONITORS_PER_USER} monitors.
          </p>
          <Link
            href="/dashboard/monitors/new"
            className="mt-6 inline-flex items-center justify-center rounded-lg bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            Add your first monitor
          </Link>
        </div>
      ) : (
        <>
          {/* Mobile card layout */}
          <div className="space-y-3 md:hidden">
            {monitors.map((monitor) => (
              <article
                key={monitor.id}
                className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      href={`/dashboard/monitors/${monitor.id}`}
                      className="block truncate font-semibold text-zinc-900 hover:underline dark:text-zinc-100"
                    >
                      {monitor.name}
                    </Link>
                    <p className="mt-0.5 truncate text-xs text-zinc-500 dark:text-zinc-400">
                      {monitor.url}
                    </p>
                  </div>
                  <StatusBadge status={monitor.status} />
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-600 dark:text-zinc-400">
                  <span>Every {monitor.interval_minutes}m</span>
                  <span>Last: {formatLastChecked(monitor.last_checked_at)}</span>
                </div>

                <div className="mt-4 flex items-center justify-end gap-2 border-t border-zinc-100 pt-3 dark:border-zinc-800">
                  <Link
                    href={`/dashboard/monitors/${monitor.id}`}
                    className="inline-flex items-center justify-center rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                  >
                    Details
                  </Link>
                  <Link
                    href={`/dashboard/monitors/${monitor.id}/edit`}
                    className="inline-flex items-center justify-center rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                  >
                    Edit
                  </Link>
                  <DeleteMonitorButton
                    monitorId={monitor.id}
                    monitorName={monitor.name}
                  />
                </div>
              </article>
            ))}
          </div>

          {/* Desktop table layout */}
          <div className="hidden overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm md:block dark:border-zinc-800 dark:bg-zinc-900">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-zinc-200 bg-zinc-50 text-xs font-medium uppercase tracking-wider text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950/60 dark:text-zinc-400">
                <tr>
                  <th className="px-5 py-3.5">Monitor</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Interval</th>
                  <th className="px-5 py-3.5">Last Checked</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {monitors.map((monitor) => (
                  <tr
                    key={monitor.id}
                    className="transition hover:bg-zinc-50/70 dark:hover:bg-zinc-800/40"
                  >
                    <td className="max-w-xs px-5 py-4">
                      <Link
                        href={`/dashboard/monitors/${monitor.id}`}
                        className="block truncate font-medium text-zinc-900 hover:underline dark:text-zinc-100"
                      >
                        {monitor.name}
                      </Link>
                      <div className="mt-0.5 truncate text-xs text-zinc-500 dark:text-zinc-400">
                        {monitor.url}
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <StatusBadge status={monitor.status} />
                    </td>
                    <td className="px-5 py-4 text-zinc-600 dark:text-zinc-300">
                      Every {monitor.interval_minutes}m
                    </td>
                    <td className="px-5 py-4 text-zinc-600 dark:text-zinc-300">
                      {formatLastChecked(monitor.last_checked_at)}
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex items-center justify-end gap-2">
                        <Link
                          href={`/dashboard/monitors/${monitor.id}`}
                          className="inline-flex items-center justify-center rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                        >
                          Details
                        </Link>
                        <Link
                          href={`/dashboard/monitors/${monitor.id}/edit`}
                          className="inline-flex items-center justify-center rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                        >
                          Edit
                        </Link>
                        <DeleteMonitorButton
                          monitorId={monitor.id}
                          monitorName={monitor.name}
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
