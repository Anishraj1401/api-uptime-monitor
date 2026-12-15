import { describe, expect, it } from "vitest";
import {
  isBlockedHostname,
  isBlockedIp,
  validatePublicMonitorUrl,
  type DnsLookupFn,
} from "@/lib/security/url";

describe("isBlockedIp", () => {
  it("blocks IPv4 loopback, private, link-local, CGNAT, and reserved addresses", () => {
    const blocked = [
      "127.0.0.1",
      "127.255.255.254",
      "10.0.0.1",
      "172.16.0.1",
      "172.31.255.255",
      "192.168.1.1",
      "169.254.169.254",
      "100.64.0.1",
      "0.0.0.0",
      "224.0.0.1",
      "255.255.255.255",
      "not-an-ip",
    ];

    for (const ip of blocked) {
      expect(isBlockedIp(ip), `Expected ${ip} to be blocked`).toBe(true);
    }
  });

  it("allows public IPv4 addresses including adjacent boundaries", () => {
    const allowed = [
      "1.1.1.1",
      "8.8.8.8",
      "93.184.216.34",
      "172.15.255.255",
      "172.32.0.1",
      "192.169.0.1",
    ];

    for (const ip of allowed) {
      expect(isBlockedIp(ip), `Expected ${ip} to be allowed`).toBe(false);
    }
  });

  it("blocks IPv6 loopback, link-local, ULA, and IPv4-mapped private addresses", () => {
    const blocked = [
      "::1",
      "[::1]",
      "::",
      "fe80::1",
      "fc00::1",
      "fd12:3456:789a::1",
      "::ffff:127.0.0.1",
      "::ffff:7f00:1",
      "::ffff:169.254.169.254",
      "::ffff:10.0.0.1",
      "64:ff9b::127.0.0.1",
    ];

    for (const ip of blocked) {
      expect(isBlockedIp(ip), `Expected ${ip} to be blocked`).toBe(true);
    }
  });

  it("allows public IPv6 addresses", () => {
    expect(isBlockedIp("2606:4700:4700::1111")).toBe(false);
    expect(isBlockedIp("2001:4860:4860::8888")).toBe(false);
    expect(isBlockedIp("::ffff:8.8.8.8")).toBe(false);
  });
});

describe("isBlockedHostname", () => {
  it("blocks localhost and internal suffixes", () => {
    expect(isBlockedHostname("localhost")).toBe(true);
    expect(isBlockedHostname("LOCALHOST.")).toBe(true);
    expect(isBlockedHostname("api.localhost")).toBe(true);
    expect(isBlockedHostname("db.internal")).toBe(true);
    expect(isBlockedHostname("nas.local")).toBe(true);
    expect(isBlockedHostname("metadata.google.internal")).toBe(true);
  });

  it("allows public hostnames", () => {
    expect(isBlockedHostname("api.github.com")).toBe(false);
    expect(isBlockedHostname("example.com")).toBe(false);
  });
});

describe("validatePublicMonitorUrl", () => {
  const publicDns: DnsLookupFn = async () => [{ address: "93.184.216.34" }];

  it("rejects non-HTTP(S) protocols and embedded credentials", async () => {
    expect((await validatePublicMonitorUrl("file:///etc/passwd", publicDns)).ok).toBe(false);
    expect((await validatePublicMonitorUrl("ftp://example.com", publicDns)).ok).toBe(false);
    expect((await validatePublicMonitorUrl("https://user:pass@example.com", publicDns)).ok).toBe(false);
  });

  it("rejects localhost and private literal IPs before DNS", async () => {
    expect((await validatePublicMonitorUrl("http://localhost:3000", publicDns)).ok).toBe(false);
    expect((await validatePublicMonitorUrl("http://127.0.0.1/health", publicDns)).ok).toBe(false);
    expect((await validatePublicMonitorUrl("http://[::1]:8080/", publicDns)).ok).toBe(false);
    expect((await validatePublicMonitorUrl("http://169.254.169.254/latest/meta-data/", publicDns)).ok).toBe(false);
  });

  it("rejects hostnames whose DNS resolves to a private or mixed IP list", async () => {
    const privateDns: DnsLookupFn = async () => [{ address: "10.0.0.5" }];
    const mixedDns: DnsLookupFn = async () => [
      { address: "93.184.216.34" },
      { address: "127.0.0.1" },
    ];

    expect((await validatePublicMonitorUrl("https://sneaky.example.com", privateDns)).ok).toBe(false);
    expect((await validatePublicMonitorUrl("https://sneaky.example.com", mixedDns)).ok).toBe(false);
  });

  it("rejects URLs when DNS lookup fails", async () => {
    const failingDns: DnsLookupFn = async () => {
      throw new Error("ENOTFOUND");
    };

    expect((await validatePublicMonitorUrl("https://missing.example.invalid", failingDns)).ok).toBe(false);
  });

  it("accepts valid public HTTP/HTTPS URLs resolving to public IPs", async () => {
    const res = await validatePublicMonitorUrl("https://example.com/health", publicDns);
    expect(res.ok).toBe(true);
    expect(res.normalizedUrl).toBe("https://example.com/health");
  });
});
