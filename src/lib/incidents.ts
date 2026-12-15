export const INCIDENT_FAILURE_THRESHOLD = 3;

export interface IncidentTransitionInput {
  consecutiveFailures: number;
  hasOpenIncident: boolean;
  checkOk: boolean;
}

export interface IncidentTransitionResult {
  nextStatus: "up" | "down";
  nextConsecutiveFailures: number;
  action: "opened" | "resolved" | "none";
}

/**
 * Computes the next monitor status, consecutive failure count, and incident transition.
 * Opens an incident on the 3rd consecutive failure if none is open; resolves on first success.
 */
export function computeIncidentTransition(
  input: IncidentTransitionInput
): IncidentTransitionResult {
  if (input.checkOk) {
    return {
      nextStatus: "up",
      nextConsecutiveFailures: 0,
      action: input.hasOpenIncident ? "resolved" : "none",
    };
  }

  const nextFailures = input.consecutiveFailures + 1;
  const shouldOpen =
    nextFailures >= INCIDENT_FAILURE_THRESHOLD && !input.hasOpenIncident;

  return {
    nextStatus: "down",
    nextConsecutiveFailures: nextFailures,
    action: shouldOpen ? "opened" : "none",
  };
}
