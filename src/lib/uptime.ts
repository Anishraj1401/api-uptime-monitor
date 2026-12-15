export interface UptimeStats {
  percentage: number | null;
  total: number;
  upCount: number;
}

/**
 * Computes rounded 2-decimal uptime percentage from aggregate counts.
 */
export function computeUptimeFromCounts(
  upCount: number,
  total: number
): UptimeStats {
  if (total <= 0) {
    return { percentage: null, total: 0, upCount: 0 };
  }
  const safeUp = Math.max(0, Math.min(upCount, total));
  const percentage = Math.round((safeUp / total) * 10000) / 100;
  return { percentage, total, upCount: safeUp };
}

/**
 * Computes uptime percentage over checks at or after `sinceIso`.
 */
export function calculateUptimePercentage(
  checks: ReadonlyArray<{ ok: boolean; checked_at: string }>,
  sinceIso: string
): UptimeStats {
  const sinceMs = new Date(sinceIso).getTime();
  if (Number.isNaN(sinceMs)) {
    return { percentage: null, total: 0, upCount: 0 };
  }

  let total = 0;
  let upCount = 0;

  for (const check of checks) {
    const checkedMs = new Date(check.checked_at).getTime();
    if (Number.isNaN(checkedMs) || checkedMs < sinceMs) continue;
    total++;
    if (check.ok) upCount++;
  }

  return computeUptimeFromCounts(upCount, total);
}

/**
 * Computes rounded average response time (ms) over checks with a non-null response_ms.
 */
export function calculateAverageResponseMs(
  checks: ReadonlyArray<{ response_ms: number | null; checked_at: string }>,
  sinceIso?: string
): number | null {
  const sinceMs = sinceIso ? new Date(sinceIso).getTime() : null;
  let sum = 0;
  let count = 0;

  for (const check of checks) {
    if (check.response_ms === null || !Number.isFinite(check.response_ms)) {
      continue;
    }
    if (sinceMs !== null && !Number.isNaN(sinceMs)) {
      const checkedMs = new Date(check.checked_at).getTime();
      if (Number.isNaN(checkedMs) || checkedMs < sinceMs) continue;
    }
    sum += check.response_ms;
    count++;
  }

  if (count === 0) return null;
  return Math.round(sum / count);
}

/**
 * Formats an incident duration cleanly (e.g. "4m 12s", "1h 15m").
 */
export function formatIncidentDuration(
  startedAt: string,
  resolvedAt: string | null,
  nowMs: number = Date.now()
): string {
  const startMs = new Date(startedAt).getTime();
  const endMs = resolvedAt ? new Date(resolvedAt).getTime() : nowMs;
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) return "—";

  const totalSeconds = Math.max(0, Math.round((endMs - startMs) / 1000));
  if (totalSeconds < 60) return `${totalSeconds}s`;

  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes < 60) {
    return seconds > 0 ? `${minutes}m ${seconds}s` : `${minutes}m`;
  }

  const hours = Math.floor(minutes / 60);
  const remMinutes = minutes % 60;
  if (hours < 24) {
    return remMinutes > 0 ? `${hours}h ${remMinutes}m` : `${hours}h`;
  }

  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours > 0 ? `${days}d ${remHours}h` : `${days}d`;
}
