import { describe, expect, it } from "vitest";
import {
  calculateAverageResponseMs,
  calculateUptimePercentage,
  computeUptimeFromCounts,
  formatIncidentDuration,
} from "@/lib/uptime";

describe("computeUptimeFromCounts", () => {
  it("returns null percentage when total is 0", () => {
    expect(computeUptimeFromCounts(0, 0)).toEqual({
      percentage: null,
      total: 0,
      upCount: 0,
    });
  });

  it("computes 2-decimal rounded percentages accurately", () => {
    expect(computeUptimeFromCounts(199, 200)).toEqual({
      percentage: 99.5,
      total: 200,
      upCount: 199,
    });
    expect(computeUptimeFromCounts(2, 3)).toEqual({
      percentage: 66.67,
      total: 3,
      upCount: 2,
    });
  });
});

describe("calculateUptimePercentage", () => {
  it("filters checks by the sinceIso boundary", () => {
    const checks = [
      { ok: false, checked_at: "2026-12-14T00:00:00Z" }, // before boundary
      { ok: true, checked_at: "2026-12-15T00:00:00Z" }, // exact boundary
      { ok: true, checked_at: "2026-12-15T06:00:00Z" },
      { ok: false, checked_at: "2026-12-15T12:00:00Z" },
    ];

    const stats = calculateUptimePercentage(checks, "2026-12-15T00:00:00Z");
    expect(stats).toEqual({
      percentage: 66.67,
      total: 3,
      upCount: 2,
    });
  });
});

describe("calculateAverageResponseMs", () => {
  it("averages numeric response times and skips nulls", () => {
    const checks = [
      { response_ms: 100, checked_at: "2026-12-15T01:00:00Z" },
      { response_ms: null, checked_at: "2026-12-15T02:00:00Z" },
      { response_ms: 201, checked_at: "2026-12-15T03:00:00Z" },
    ];

    expect(calculateAverageResponseMs(checks)).toBe(151);
    expect(
      calculateAverageResponseMs([{ response_ms: null, checked_at: "2026-12-15T01:00:00Z" }])
    ).toBeNull();
  });
});

describe("formatIncidentDuration", () => {
  it("formats seconds, minutes, hours, and ongoing incidents", () => {
    expect(
      formatIncidentDuration("2026-12-15T10:00:00Z", "2026-12-15T10:00:45Z")
    ).toBe("45s");
    expect(
      formatIncidentDuration("2026-12-15T10:00:00Z", "2026-12-15T10:04:12Z")
    ).toBe("4m 12s");
    expect(
      formatIncidentDuration("2026-12-15T10:00:00Z", "2026-12-15T12:15:00Z")
    ).toBe("2h 15m");
    expect(
      formatIncidentDuration(
        "2026-12-15T10:00:00Z",
        null,
        new Date("2026-12-15T10:05:00Z").getTime()
      )
    ).toBe("5m");
  });
});
