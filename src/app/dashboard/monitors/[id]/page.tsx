import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ResponseTimeChart,
  type ChartPoint,
} from "@/components/response-time-chart";
import { StatusBadge } from "@/components/status-badge";
import { createClient } from "@/lib/supabase/server";
import {
  calculateAverageResponseMs,
  computeUptimeFromCounts,
  formatIncidentDuration,
} from "@/lib/uptime";
import { isValidUuid } from "@/lib/validation/monitor";
import type { Check, Incident, Monitor } from "@/types/database";

interface MonitorDetailPageProps {
  params: Promise<{ id: string }>;
}

function formatDateTime(timestamp: string | null): string {
  if (!timestamp) return "—";
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function formatShortTime(timestamp: string): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

async function loadMonitorDetail(monitorId: string, userId: string) {
  const supabase = await createClient();

  const { data: monitorData, error: monitorError } = await supabase
    .from("monitors")
    .select("*")
    .eq("id", monitorId)
    .eq("user_id", userId)
    .single();

  if (monitorError || !monitorData) {
    return null;
  }

  const monitor = monitorData as Monitor;
  const nowMs = Date.now();
  const since24h = new Date(nowMs - 24 * 60 * 60 * 1000).toISOString();
  const since7d = new Date(nowMs - 7 * 24 * 60 * 60 * 1000).toISOString();

  // Exact aggregate counts match the database even when >1,000 checks exist
  const [
    total24hRes,
    up24hRes,
    total7dRes,
    up7dRes,
    recent24hChecksRes,
    latestChecksRes,
    incidentsRes,
  ] = await Promise.all([
    supabase
      .from("checks")
      .select("*", { count: "exact", head: true })
      .eq("monitor_id", monitor.id)
      .gte("checked_at", since24h),
    supabase
      .from("checks")
      .select("*", { count: "exact", head: true })
      .eq("monitor_id", monitor.id)
      .eq("ok", true)
      .gte("checked_at", since24h),
    supabase
      .from("checks")
      .select("*", { count: "exact", head: true })
      .eq("monitor_id", monitor.id)
      .gte("checked_at", since7d),
    supabase
      .from("checks")
      .select("*", { count: "exact", head: true })
      .eq("monitor_id", monitor.id)
      .eq("ok", true)
      .gte("checked_at", since7d),
    supabase
      .from("checks")
      .select("*")
      .eq("monitor_id", monitor.id)
      .gte("checked_at", since24h)
      .order("checked_at", { ascending: false })
      .limit(1000),
    supabase
      .from("checks")
      .select("*")
      .eq("monitor_id", monitor.id)
      .order("checked_at", { ascending: false })
      .limit(20),
    supabase
      .from("incidents")
      .select("*")
      .eq("monitor_id", monitor.id)
      .order("started_at", { ascending: false })
      .limit(50),
  ]);

  return {
    monitor,
    nowMs,
    uptime24h: computeUptimeFromCounts(
      up24hRes.count ?? 0,
      total24hRes.count ?? 0
    ),
    uptime7d: computeUptimeFromCounts(
      up7dRes.count ?? 0,
      total7dRes.count ?? 0
    ),
    checks24hAsc: [...((recent24hChecksRes.data ?? []) as Check[])].reverse(),
    latestChecks: (latestChecksRes.data ?? []) as Check[],
    incidents: (incidentsRes.data ?? []) as Incident[],
  };
}

export default async function MonitorDetailPage({
  params,
}: MonitorDetailPageProps) {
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

  const detail = await loadMonitorDetail(id, user.id);
  if (!detail) {
    notFound();
  }

  const {
    monitor,
    nowMs,
    uptime24h,
    uptime7d,
    checks24hAsc,
    latestChecks,
    incidents,
  } = detail;
  const avgResponseMs = calculateAverageResponseMs(checks24hAsc);

  const chartPoints: ChartPoint[] = checks24hAsc.map((check) => ({
    id: check.id,
    checkedAt: check.checked_at,
    label: formatShortTime(check.checked_at),
    responseMs: check.response_ms,
    ok: check.ok,
    statusCode: check.status_code,
    error: check.error,
  }));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <Link
            href="/dashboard"
            className="text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
          >
            ← Back to monitors
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h1 className="truncate text-2xl font-semibold tracking-tight">
              {monitor.name}
            </h1>
            <StatusBadge status={monitor.status} />
          </div>
          <p className="mt-1 break-all text-sm text-zinc-600 dark:text-zinc-400">
            {monitor.url} · Every {monitor.interval_minutes}m
          </p>
        </div>

        <Link
          href={`/dashboard/monitors/${monitor.id}/edit`}
          className="inline-flex shrink-0 items-center justify-center rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
        >
          Edit monitor
        </Link>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Uptime (24h)
          </p>
          <p className="mt-2 text-2xl font-semibold tracking-tight">
            {uptime24h.percentage !== null ? `${uptime24h.percentage}%` : "—"}
          </p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            {uptime24h.upCount} / {uptime24h.total} checks up
          </p>
        </div>

        <div className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Uptime (7d)
          </p>
          <p className="mt-2 text-2xl font-semibold tracking-tight">
            {uptime7d.percentage !== null ? `${uptime7d.percentage}%` : "—"}
          </p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            {uptime7d.upCount} / {uptime7d.total} checks up
          </p>
        </div>

        <div className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Avg response (24h)
          </p>
          <p className="mt-2 text-2xl font-semibold tracking-tight">
            {avgResponseMs !== null ? `${avgResponseMs} ms` : "—"}
          </p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Based on {checks24hAsc.length} checks
          </p>
        </div>

        <div className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Incidents
          </p>
          <p className="mt-2 text-2xl font-semibold tracking-tight">
            {incidents.length}
          </p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            {incidents.some((inc) => inc.resolved_at === null)
              ? "Active incident ongoing"
              : "All resolved"}
          </p>
        </div>
      </div>

      {/* Response-time chart */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-5 sm:p-6 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold tracking-tight">
              Response time (Last 24 hours)
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Latency in milliseconds for recent checks
            </p>
          </div>
        </div>
        <ResponseTimeChart data={chartPoints} />
      </section>

      {/* Incident history */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-5 sm:p-6 dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="text-base font-semibold tracking-tight">
          Incident history
        </h2>
        <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
          Opened after 3 consecutive failed checks; resolved on recovery.
        </p>

        {incidents.length === 0 ? (
          <p className="mt-4 text-sm text-zinc-500 dark:text-zinc-400">
            No incidents recorded for this monitor yet.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-zinc-200 dark:divide-zinc-800">
            {incidents.map((incident) => {
              const isOngoing = incident.resolved_at === null;
              return (
                <div
                  key={incident.id}
                  className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className={
                        isOngoing
                          ? "inline-flex items-center rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-700 ring-1 ring-inset ring-red-600/20 dark:bg-red-950/60 dark:text-red-300"
                          : "inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/20 dark:bg-emerald-950/60 dark:text-emerald-300"
                      }
                    >
                      {isOngoing ? "Ongoing" : "Resolved"}
                    </span>
                    <span className="text-sm text-zinc-800 dark:text-zinc-200">
                      Started {formatDateTime(incident.started_at)}
                    </span>
                  </div>

                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    {isOngoing
                      ? `Ongoing (${formatIncidentDuration(incident.started_at, null, nowMs)})`
                      : `Resolved ${formatDateTime(incident.resolved_at)} · Duration ${formatIncidentDuration(incident.started_at, incident.resolved_at, nowMs)}`}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Recent checks */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-5 sm:p-6 dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="text-base font-semibold tracking-tight">
          Recent checks
        </h2>
        <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
          Latest 20 checks (checks older than 30 days are automatically purged
          daily).
        </p>

        {latestChecks.length === 0 ? (
          <p className="mt-4 text-sm text-zinc-500 dark:text-zinc-400">
            No checks recorded yet.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="border-b border-zinc-200 text-xs uppercase text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
                <tr>
                  <th className="py-2 pr-4">Checked at</th>
                  <th className="py-2 pr-4">Result</th>
                  <th className="py-2 pr-4">HTTP</th>
                  <th className="py-2 pr-4">Latency</th>
                  <th className="py-2">Error</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {latestChecks.map((check) => (
                  <tr key={check.id}>
                    <td className="whitespace-nowrap py-2.5 pr-4 text-zinc-600 dark:text-zinc-300">
                      {formatDateTime(check.checked_at)}
                    </td>
                    <td className="py-2.5 pr-4">
                      <span
                        className={
                          check.ok
                            ? "font-medium text-emerald-600 dark:text-emerald-400"
                            : "font-medium text-red-600 dark:text-red-400"
                        }
                      >
                        {check.ok ? "Up" : "Down"}
                      </span>
                    </td>
                    <td className="py-2.5 pr-4 text-zinc-600 dark:text-zinc-300">
                      {check.status_code ?? "—"}
                    </td>
                    <td className="whitespace-nowrap py-2.5 pr-4 text-zinc-600 dark:text-zinc-300">
                      {check.response_ms !== null
                        ? `${check.response_ms} ms`
                        : "—"}
                    </td>
                    <td className="max-w-xs truncate py-2.5 text-zinc-500 dark:text-zinc-400">
                      {check.error ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
