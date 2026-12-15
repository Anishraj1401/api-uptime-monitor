import { createClient } from "npm:@supabase/supabase-js@2";

const CHECK_TIMEOUT_MS = 10_000;
const MAX_REDIRECTS = 5;
const CONCURRENCY_LIMIT = 10;
const BATCH_LIMIT = 50;

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata.google.internal",
  "metadata.goog",
]);

const BLOCKED_SUFFIXES = [".localhost", ".local", ".internal", ".arpa"];

interface DueMonitor {
  id: string;
  user_id: string;
  name: string;
  url: string;
  interval_minutes: number;
  status: "pending" | "up" | "down";
  consecutive_failures: number;
}

interface CheckOutcome {
  statusCode: number | null;
  responseMs: number;
  ok: boolean;
  error: string | null;
}

interface TransitionRow {
  action: "opened" | "resolved" | "none";
  incident_id: string | null;
  started_at: string | null;
  resolved_at: string | null;
  consecutive_failures: number;
}

function timingSafeEqual(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const aBytes = encoder.encode(a);
  const bBytes = encoder.encode(b);
  const len = Math.max(aBytes.length, bBytes.length);
  let diff = aBytes.length ^ bBytes.length;
  for (let i = 0; i < len; i++) {
    diff |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
  }
  return diff === 0;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatDuration(startedAt: string, resolvedAt: string): string {
  const diffMs = Math.max(
    0,
    new Date(resolvedAt).getTime() - new Date(startedAt).getTime()
  );
  const totalSeconds = Math.round(diffMs / 1000);
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes < 60) return seconds > 0 ? `${minutes}m ${seconds}s` : `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const remMinutes = minutes % 60;
  return remMinutes > 0 ? `${hours}h ${remMinutes}m` : `${hours}h`;
}

function ipv4ToUint32(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let result = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const num = Number(part);
    if (num < 0 || num > 255) return null;
    result = (result << 8) | num;
  }
  return result >>> 0;
}

function isInCidr4(ipInt: number, baseStr: string, prefixLen: number): boolean {
  const baseInt = ipv4ToUint32(baseStr);
  if (baseInt === null) return false;
  const mask = prefixLen === 0 ? 0 : (~0 << (32 - prefixLen)) >>> 0;
  return (ipInt & mask) === (baseInt & mask);
}

function isBlockedIpv4(ip: string): boolean {
  const ipInt = ipv4ToUint32(ip);
  if (ipInt === null) return true;

  return (
    isInCidr4(ipInt, "0.0.0.0", 8) ||
    isInCidr4(ipInt, "10.0.0.0", 8) ||
    isInCidr4(ipInt, "100.64.0.0", 10) ||
    isInCidr4(ipInt, "127.0.0.0", 8) ||
    isInCidr4(ipInt, "169.254.0.0", 16) ||
    isInCidr4(ipInt, "172.16.0.0", 12) ||
    isInCidr4(ipInt, "192.0.0.0", 24) ||
    isInCidr4(ipInt, "192.0.2.0", 24) ||
    isInCidr4(ipInt, "192.168.0.0", 16) ||
    isInCidr4(ipInt, "198.18.0.0", 15) ||
    isInCidr4(ipInt, "198.51.100.0", 24) ||
    isInCidr4(ipInt, "203.0.113.0", 24) ||
    isInCidr4(ipInt, "224.0.0.0", 4) ||
    isInCidr4(ipInt, "240.0.0.0", 4)
  );
}

function parseIpv6Hextets(rawIp: string): number[] | null {
  const ip = rawIp.split("%")[0].toLowerCase();
  let working = ip;
  const lastColon = working.lastIndexOf(":");
  if (lastColon !== -1 && working.slice(lastColon + 1).includes(".")) {
    const ipv4Part = working.slice(lastColon + 1);
    const ipInt = ipv4ToUint32(ipv4Part);
    if (ipInt === null) return null;
    const hi = ((ipInt >>> 16) & 0xffff).toString(16);
    const lo = (ipInt & 0xffff).toString(16);
    working = `${working.slice(0, lastColon)}:${hi}:${lo}`;
  }

  const halves = working.split("::");
  if (halves.length > 2) return null;

  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(":") : [];

  if (halves.length === 1 && left.length !== 8) return null;
  if (halves.length === 2 && left.length + right.length >= 8) return null;

  const missing = halves.length === 2 ? 8 - (left.length + right.length) : 0;
  const full = [...left, ...Array(missing).fill("0"), ...right];
  if (full.length !== 8) return null;

  const hextets: number[] = [];
  for (const h of full) {
    if (!/^[0-9a-f]{1,4}$/.test(h)) return null;
    hextets.push(parseInt(h, 16));
  }
  return hextets;
}

function isBlockedIpv6(ip: string): boolean {
  const hextets = parseIpv6Hextets(ip);
  if (!hextets) return true;

  if (hextets.every((h) => h === 0)) return true;
  if (hextets.slice(0, 7).every((h) => h === 0) && hextets[7] === 1) {
    return true;
  }

  const isV4Mapped =
    hextets.slice(0, 5).every((h) => h === 0) && hextets[5] === 0xffff;
  const isV4Compatible = hextets.slice(0, 6).every((h) => h === 0);
  if (isV4Mapped || isV4Compatible) {
    const embeddedIpv4 = [
      (hextets[6] >>> 8) & 0xff,
      hextets[6] & 0xff,
      (hextets[7] >>> 8) & 0xff,
      hextets[7] & 0xff,
    ].join(".");
    return isBlockedIpv4(embeddedIpv4);
  }

  if (
    hextets[0] === 0x0064 &&
    hextets[1] === 0xff9b &&
    hextets.slice(2, 6).every((h) => h === 0)
  ) {
    const embeddedIpv4 = [
      (hextets[6] >>> 8) & 0xff,
      hextets[6] & 0xff,
      (hextets[7] >>> 8) & 0xff,
      hextets[7] & 0xff,
    ].join(".");
    return isBlockedIpv4(embeddedIpv4);
  }

  if ((hextets[0] & 0xfe00) === 0xfc00) return true;
  if ((hextets[0] & 0xffc0) === 0xfe80) return true;
  if ((hextets[0] & 0xff00) === 0xff00) return true;
  if (
    hextets[0] === 0x0100 &&
    hextets[1] === 0 &&
    hextets[2] === 0 &&
    hextets[3] === 0
  ) {
    return true;
  }

  return false;
}

function isBlockedIp(rawIp: string): boolean {
  const cleaned = rawIp.trim().replace(/^\[|\]$/g, "");
  if (ipv4ToUint32(cleaned) !== null) return isBlockedIpv4(cleaned);
  if (cleaned.includes(":")) return isBlockedIpv6(cleaned);
  return true;
}

function isBlockedHostname(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase().replace(/\.+$/, "");
  if (!normalized) return true;
  if (BLOCKED_HOSTNAMES.has(normalized)) return true;
  return BLOCKED_SUFFIXES.some((suffix) => normalized.endsWith(suffix));
}

async function resolveAndValidateHost(
  hostname: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const host = hostname.replace(/^\[|\]$/g, "");
  if (isBlockedHostname(host)) {
    return { ok: false, error: "Blocked localhost or internal hostname" };
  }

  if (ipv4ToUint32(host) !== null || host.includes(":")) {
    if (isBlockedIp(host)) {
      return {
        ok: false,
        error: "Blocked private, loopback, or link-local IP address",
      };
    }
    return { ok: true };
  }

  const ips: string[] = [];
  let sawError: unknown = null;

  for (const recordType of ["A", "AAAA"] as const) {
    try {
      const records = await Deno.resolveDns(host, recordType);
      ips.push(...records);
    } catch (err) {
      if (!(err instanceof Deno.errors.NotFound)) {
        sawError = err;
      }
    }
  }

  if (ips.length === 0) {
    return {
      ok: false,
      error:
        sawError instanceof Error
          ? `DNS lookup failed: ${sawError.message}`
          : "DNS lookup returned no IP addresses",
    };
  }

  for (const ip of ips) {
    if (isBlockedIp(ip)) {
      return {
        ok: false,
        error: "Blocked private, loopback, or link-local IP after DNS lookup",
      };
    }
  }

  return { ok: true };
}

async function checkSingleUrl(rawUrl: string): Promise<CheckOutcome> {
  const startedAt = performance.now();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS);

  try {
    let currentUrl: URL;
    try {
      currentUrl = new URL(rawUrl);
    } catch {
      return {
        statusCode: null,
        responseMs: Math.round(performance.now() - startedAt),
        ok: false,
        error: "Invalid monitor URL",
      };
    }

    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (
        currentUrl.protocol !== "http:" &&
        currentUrl.protocol !== "https:"
      ) {
        return {
          statusCode: null,
          responseMs: Math.round(performance.now() - startedAt),
          ok: false,
          error: "Blocked non-HTTP(S) protocol",
        };
      }

      if (currentUrl.username || currentUrl.password) {
        return {
          statusCode: null,
          responseMs: Math.round(performance.now() - startedAt),
          ok: false,
          error: "Blocked URL with embedded credentials",
        };
      }

      const hostCheck = await resolveAndValidateHost(currentUrl.hostname);
      if (!hostCheck.ok) {
        return {
          statusCode: null,
          responseMs: Math.round(performance.now() - startedAt),
          ok: false,
          error: hostCheck.error,
        };
      }

      const response = await fetch(currentUrl.toString(), {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent": "API-Uptime-Monitor/1.0",
        },
      });

      const isRedirect =
        response.status === 301 ||
        response.status === 302 ||
        response.status === 303 ||
        response.status === 307 ||
        response.status === 308;

      await response.body?.cancel();

      if (isRedirect) {
        const location = response.headers.get("location");
        if (!location) {
          return {
            statusCode: response.status,
            responseMs: Math.round(performance.now() - startedAt),
            ok: false,
            error: "Redirect response missing Location header",
          };
        }

        if (hop === MAX_REDIRECTS) {
          return {
            statusCode: response.status,
            responseMs: Math.round(performance.now() - startedAt),
            ok: false,
            error: `Too many redirects (max ${MAX_REDIRECTS})`,
          };
        }

        try {
          currentUrl = new URL(location, currentUrl);
        } catch {
          return {
            statusCode: response.status,
            responseMs: Math.round(performance.now() - startedAt),
            ok: false,
            error: "Invalid redirect Location URL",
          };
        }
        continue;
      }

      const responseMs = Math.round(performance.now() - startedAt);
      const ok = response.status >= 200 && response.status < 300;
      return {
        statusCode: response.status,
        responseMs,
        ok,
        error: ok ? null : `HTTP ${response.status}`,
      };
    }

    return {
      statusCode: null,
      responseMs: Math.round(performance.now() - startedAt),
      ok: false,
      error: "Redirect loop exceeded",
    };
  } catch (err) {
    const responseMs = Math.round(performance.now() - startedAt);
    const isAbort =
      (err instanceof DOMException && err.name === "AbortError") ||
      (err instanceof Error && err.name === "AbortError");
    return {
      statusCode: null,
      responseMs,
      ok: false,
      error: isAbort
        ? `Request timed out after ${CHECK_TIMEOUT_MS / 1000}s`
        : err instanceof Error
          ? err.message
          : "Network request failed",
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let nextIndex = 0;

  async function runner() {
    while (nextIndex < items.length) {
      const idx = nextIndex++;
      results[idx] = await worker(items[idx]);
    }
  }

  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    () => runner()
  );
  await Promise.all(workers);
  return results;
}

async function sendIncidentEmail(params: {
  resendApiKey: string;
  fromEmail: string;
  toEmail: string;
  monitor: DueMonitor;
  outcome: CheckOutcome;
  transition: TransitionRow;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const { resendApiKey, fromEmail, toEmail, monitor, outcome, transition } =
    params;
  const isDown = transition.action === "opened";

  const subject = isDown
    ? `[DOWN] ${monitor.name} is unreachable`
    : `[RECOVERED] ${monitor.name} is back up`;

  const reason =
    outcome.error ??
    (outcome.statusCode ? `HTTP ${outcome.statusCode}` : "Check failed");

  const durationText =
    !isDown && transition.started_at && transition.resolved_at
      ? formatDuration(transition.started_at, transition.resolved_at)
      : null;

  const safeName = escapeHtml(monitor.name);
  const safeUrl = escapeHtml(monitor.url);
  const safeReason = escapeHtml(reason);

  const html = isDown
    ? `
      <div style="font-family:system-ui,sans-serif;line-height:1.5;color:#111827">
        <h2 style="color:#dc2626;margin-bottom:8px;">Monitor Down: ${safeName}</h2>
        <p>Your endpoint failed <strong>3 consecutive checks</strong> and an incident was opened.</p>
        <ul>
          <li><strong>URL:</strong> ${safeUrl}</li>
          <li><strong>Last error:</strong> ${safeReason}</li>
          <li><strong>Started at:</strong> ${escapeHtml(transition.started_at ?? "")}</li>
        </ul>
      </div>
    `
    : `
      <div style="font-family:system-ui,sans-serif;line-height:1.5;color:#111827">
        <h2 style="color:#059669;margin-bottom:8px;">Monitor Recovered: ${safeName}</h2>
        <p>Your endpoint is responding normally again and the incident has been resolved.</p>
        <ul>
          <li><strong>URL:</strong> ${safeUrl}</li>
          <li><strong>Status:</strong> HTTP ${outcome.statusCode ?? 200} (${outcome.responseMs} ms)</li>
          ${durationText ? `<li><strong>Downtime duration:</strong> ${escapeHtml(durationText)}</li>` : ""}
          <li><strong>Resolved at:</strong> ${escapeHtml(transition.resolved_at ?? "")}</li>
        </ul>
      </div>
    `;

  const text = isDown
    ? `Monitor Down: ${monitor.name}\nURL: ${monitor.url}\nFailed 3 consecutive checks.\nLast error: ${reason}\nStarted at: ${transition.started_at ?? ""}`
    : `Monitor Recovered: ${monitor.name}\nURL: ${monitor.url}\nStatus: HTTP ${outcome.statusCode ?? 200} (${outcome.responseMs} ms)\n${durationText ? `Downtime duration: ${durationText}\n` : ""}Resolved at: ${transition.resolved_at ?? ""}`;

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${resendApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: fromEmail,
      to: [toEmail],
      subject,
      html,
      text,
    }),
  });

  if (!response.ok) {
    const bodyText = await response.text();
    return {
      ok: false,
      error: `Resend HTTP ${response.status}: ${bodyText}`,
    };
  }

  return { ok: true };
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }

  const expectedSecret = Deno.env.get("CRON_SECRET") ?? "";
  if (!expectedSecret) {
    return Response.json(
      { error: "CRON_SECRET is not configured" },
      { status: 500 }
    );
  }

  const providedSecret = req.headers.get("x-cron-secret") ?? "";
  if (!providedSecret || !timingSafeEqual(providedSecret, expectedSecret)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !serviceRoleKey) {
    return Response.json(
      { error: "Supabase service credentials missing" },
      { status: 500 }
    );
  }

  const resendApiKey = Deno.env.get("RESEND_API_KEY") ?? "";
  const resendFromEmail =
    Deno.env.get("RESEND_FROM_EMAIL") ||
    "API Uptime Monitor <onboarding@resend.dev>";

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });

  const { data: dueMonitors, error: claimError } = await supabase.rpc(
    "claim_due_monitors",
    { p_limit: BATCH_LIMIT }
  );

  if (claimError) {
    return Response.json(
      { error: `Failed to claim due monitors: ${claimError.message}` },
      { status: 500 }
    );
  }

  const monitors = (dueMonitors ?? []) as DueMonitor[];
  if (monitors.length === 0) {
    return Response.json({ checked: 0, alertsSent: 0 });
  }

  const checkOutcomes = await runWithConcurrency(
    monitors,
    CONCURRENCY_LIMIT,
    async (monitor) => {
      const outcome = await checkSingleUrl(monitor.url);
      return { monitor, outcome };
    }
  );

  const nowIso = new Date().toISOString();
  const userEmailCache = new Map<string, string | null>();
  let alertsSent = 0;
  const alertErrors: string[] = [];
  const transitionSummaries: Array<{
    monitorId: string;
    ok: boolean;
    statusCode: number | null;
    responseMs: number;
    action: string;
    error: string | null;
  }> = [];

  for (const { monitor, outcome } of checkOutcomes) {
    const { data: transitionRows, error: transitionError } = await supabase.rpc(
      "record_monitor_check_and_transition",
      {
        p_monitor_id: monitor.id,
        p_status_code: outcome.statusCode,
        p_response_ms: outcome.responseMs,
        p_ok: outcome.ok,
        p_error: outcome.error,
        p_checked_at: nowIso,
      }
    );

    if (transitionError) {
      alertErrors.push(
        `Monitor ${monitor.id} transition failed: ${transitionError.message}`
      );
      continue;
    }

    const transition = ((transitionRows as TransitionRow[] | null)?.[0]) ?? {
      action: "none",
      incident_id: null,
      started_at: null,
      resolved_at: null,
      consecutive_failures: 0,
    };

    transitionSummaries.push({
      monitorId: monitor.id,
      ok: outcome.ok,
      statusCode: outcome.statusCode,
      responseMs: outcome.responseMs,
      action: transition.action,
      error: outcome.error,
    });

    if (transition.action === "opened" || transition.action === "resolved") {
      if (!resendApiKey) {
        alertErrors.push(
          `RESEND_API_KEY not configured; skipped ${transition.action} alert for ${monitor.name}`
        );
        continue;
      }

      let email = userEmailCache.get(monitor.user_id);
      if (email === undefined) {
        const { data: userData, error: userError } =
          await supabase.auth.admin.getUserById(monitor.user_id);
        email = !userError && userData.user?.email ? userData.user.email : null;
        userEmailCache.set(monitor.user_id, email);
      }

      if (!email) {
        alertErrors.push(`No email found for user ${monitor.user_id}`);
        continue;
      }

      const emailResult = await sendIncidentEmail({
        resendApiKey,
        fromEmail: resendFromEmail,
        toEmail: email,
        monitor,
        outcome,
        transition,
      });

      if (emailResult.ok) {
        alertsSent++;
      } else {
        alertErrors.push(
          `Failed ${transition.action} email for ${monitor.name}: ${emailResult.error}`
        );
      }
    }
  }

  return Response.json({
    checked: monitors.length,
    alertsSent,
    alertErrors,
    results: transitionSummaries,
  });
});
