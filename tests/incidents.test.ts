import { describe, expect, it } from "vitest";
import { computeIncidentTransition } from "@/lib/incidents";

describe("computeIncidentTransition", () => {
  it("does not open an incident on the 1st or 2nd consecutive failure", () => {
    expect(
      computeIncidentTransition({
        consecutiveFailures: 0,
        hasOpenIncident: false,
        checkOk: false,
      })
    ).toEqual({
      nextStatus: "down",
      nextConsecutiveFailures: 1,
      action: "none",
    });

    expect(
      computeIncidentTransition({
        consecutiveFailures: 1,
        hasOpenIncident: false,
        checkOk: false,
      })
    ).toEqual({
      nextStatus: "down",
      nextConsecutiveFailures: 2,
      action: "none",
    });
  });

  it("opens an incident on the 3rd consecutive failure", () => {
    expect(
      computeIncidentTransition({
        consecutiveFailures: 2,
        hasOpenIncident: false,
        checkOk: false,
      })
    ).toEqual({
      nextStatus: "down",
      nextConsecutiveFailures: 3,
      action: "opened",
    });
  });

  it("never opens a duplicate incident when one is already open", () => {
    expect(
      computeIncidentTransition({
        consecutiveFailures: 3,
        hasOpenIncident: true,
        checkOk: false,
      })
    ).toEqual({
      nextStatus: "down",
      nextConsecutiveFailures: 4,
      action: "none",
    });
  });

  it("resolves an open incident on the next successful check", () => {
    expect(
      computeIncidentTransition({
        consecutiveFailures: 5,
        hasOpenIncident: true,
        checkOk: true,
      })
    ).toEqual({
      nextStatus: "up",
      nextConsecutiveFailures: 0,
      action: "resolved",
    });
  });

  it("resets consecutive failures without resolving when no incident was open", () => {
    expect(
      computeIncidentTransition({
        consecutiveFailures: 2,
        hasOpenIncident: false,
        checkOk: true,
      })
    ).toEqual({
      nextStatus: "up",
      nextConsecutiveFailures: 0,
      action: "none",
    });
  });
});
