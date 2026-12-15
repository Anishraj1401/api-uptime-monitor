import { lookup } from "node:dns/promises";
import net from "node:net";

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata.google.internal",
  "metadata.goog",
]);

const BLOCKED_SUFFIXES = [".localhost", ".local", ".internal", ".arpa"];

/**
 * Parses a dotted IPv4 address string into a 32-bit unsigned integer, or null if invalid.
 */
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
    isInCidr4(ipInt, "0.0.0.0", 8) || // Current network / unspecified
    isInCidr4(ipInt, "10.0.0.0", 8) || // Private RFC 1918
    isInCidr4(ipInt, "100.64.0.0", 10) || // Carrier-grade NAT (RFC 6598)
    isInCidr4(ipInt, "127.0.0.0", 8) || // Loopback
    isInCidr4(ipInt, "169.254.0.0", 16) || // Link-local & cloud metadata
    isInCidr4(ipInt, "172.16.0.0", 12) || // Private RFC 1918
    isInCidr4(ipInt, "192.0.0.0", 24) || // IETF protocol assignments
    isInCidr4(ipInt, "192.0.2.0", 24) || // TEST-NET-1
    isInCidr4(ipInt, "192.168.0.0", 16) || // Private RFC 1918
    isInCidr4(ipInt, "198.18.0.0", 15) || // Benchmarking
    isInCidr4(ipInt, "198.51.100.0", 24) || // TEST-NET-2
    isInCidr4(ipInt, "203.0.113.0", 24) || // TEST-NET-3
    isInCidr4(ipInt, "224.0.0.0", 4) || // Multicast
    isInCidr4(ipInt, "240.0.0.0", 4) // Reserved / broadcast
  );
}

/**
 * Expands a valid IPv6 address (with optional :: and optional trailing IPv4) into 8 16-bit hextets.
 */
function parseIpv6Hextets(rawIp: string): number[] | null {
  // Strip zone ID if present (e.g. fe80::1%eth0)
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

  // Unspecified (::)
  if (hextets.every((h) => h === 0)) return true;

  // Loopback (::1)
  if (hextets.slice(0, 7).every((h) => h === 0) && hextets[7] === 1) {
    return true;
  }

  // IPv4-mapped IPv6 (::ffff:0:0/96) and IPv4-compatible (::/96)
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

  // NAT64 (64:ff9b::/96)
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

  // Unique local addresses (fc00::/7)
  if ((hextets[0] & 0xfe00) === 0xfc00) return true;

  // Link-local unicast (fe80::/10)
  if ((hextets[0] & 0xffc0) === 0xfe80) return true;

  // Multicast (ff00::/8)
  if ((hextets[0] & 0xff00) === 0xff00) return true;

  // Discard prefix (100::/64)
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

/**
 * Returns true if the IP literal is loopback, private, link-local, or otherwise non-public.
 */
export function isBlockedIp(rawIp: string): boolean {
  const cleaned = rawIp.trim().replace(/^\[|\]$/g, "");
  const version = net.isIP(cleaned);
  if (version === 4) return isBlockedIpv4(cleaned);
  if (version === 6) return isBlockedIpv6(cleaned);
  return true;
}

/**
 * Checks whether a hostname string is explicitly local/internal before DNS resolution.
 */
export function isBlockedHostname(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase().replace(/\.+$/, "");
  if (!normalized) return true;
  if (BLOCKED_HOSTNAMES.has(normalized)) return true;
  return BLOCKED_SUFFIXES.some((suffix) => normalized.endsWith(suffix));
}

export interface UrlValidationResult {
  ok: boolean;
  normalizedUrl?: string;
  error?: string;
}

export type DnsLookupFn = (
  hostname: string
) => Promise<ReadonlyArray<{ address: string }>>;

const defaultDnsLookup: DnsLookupFn = (hostname) =>
  lookup(hostname, { all: true, verbatim: true });

/**
 * Validates that a URL is HTTP/HTTPS, has no embedded credentials,
 * is not a local/private hostname, and resolves only to public IPs.
 */
export async function validatePublicMonitorUrl(
  rawUrl: string,
  lookupFn: DnsLookupFn = defaultDnsLookup
): Promise<UrlValidationResult> {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) {
    return {
      ok: false,
      error: "URL must be between 1 and 2048 characters.",
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: "Please enter a valid URL (including https://)." };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, error: "Only http:// and https:// URLs are allowed." };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, error: "URLs cannot include embedded credentials." };
  }

  const host = parsed.hostname.replace(/^\[|\]$/g, "");
  if (isBlockedHostname(host)) {
    return {
      ok: false,
      error: "Localhost and internal hostnames are not allowed.",
    };
  }

  // If the host is already an IP literal, validate it directly.
  if (net.isIP(host) !== 0) {
    if (isBlockedIp(host)) {
      return {
        ok: false,
        error: "Private, loopback, and link-local IP addresses are not allowed.",
      };
    }
    return { ok: true, normalizedUrl: parsed.toString() };
  }

  // Resolve DNS and reject if any returned IP is private/loopback/link-local.
  try {
    const records = await lookupFn(host);
    if (records.length === 0) {
      return { ok: false, error: "Hostname did not resolve to any IP address." };
    }
    for (const record of records) {
      if (isBlockedIp(record.address)) {
        return {
          ok: false,
          error:
            "URL resolves to a private, loopback, or link-local IP address.",
        };
      }
    }
  } catch {
    return {
      ok: false,
      error: "Could not resolve hostname via DNS. Check the URL and try again.",
    };
  }

  return { ok: true, normalizedUrl: parsed.toString() };
}
