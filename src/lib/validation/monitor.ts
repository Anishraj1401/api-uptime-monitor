import { validatePublicMonitorUrl } from "@/lib/security/url";

export const MAX_MONITORS_PER_USER = 10;
export const ALLOWED_INTERVAL_MINUTES = [1, 5, 10, 15, 30, 60] as const;

export interface ValidatedMonitorInput {
  name: string;
  url: string;
  interval_minutes: number;
}

export type MonitorInputValidationResult =
  | { ok: true; data: ValidatedMonitorInput }
  | { ok: false; error: string };

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}

/**
 * Validates monitor form input on the server, including SSRF-safe URL & DNS checks.
 */
export async function validateMonitorInput(
  formData: FormData
): Promise<MonitorInputValidationResult> {
  const rawName = formData.get("name");
  const rawUrl = formData.get("url");
  const rawInterval = formData.get("interval_minutes");

  const name = typeof rawName === "string" ? rawName.trim() : "";
  if (name.length < 1 || name.length > 100) {
    return {
      ok: false,
      error: "Monitor name must be between 1 and 100 characters.",
    };
  }

  const urlInput = typeof rawUrl === "string" ? rawUrl : "";
  const urlCheck = await validatePublicMonitorUrl(urlInput);
  if (!urlCheck.ok || !urlCheck.normalizedUrl) {
    return { ok: false, error: urlCheck.error ?? "Invalid monitor URL." };
  }

  const interval =
    typeof rawInterval === "string" ? Number.parseInt(rawInterval, 10) : NaN;
  if (
    !Number.isInteger(interval) ||
    !(ALLOWED_INTERVAL_MINUTES as readonly number[]).includes(interval)
  ) {
    return {
      ok: false,
      error: "Check interval must be 1, 5, 10, 15, 30, or 60 minutes.",
    };
  }

  return {
    ok: true,
    data: {
      name,
      url: urlCheck.normalizedUrl,
      interval_minutes: interval,
    },
  };
}
