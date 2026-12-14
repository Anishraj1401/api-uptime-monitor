export type MonitorStatus = "pending" | "up" | "down";

export interface Monitor {
  id: string;
  user_id: string;
  name: string;
  url: string;
  interval_minutes: number;
  status: MonitorStatus;
  consecutive_failures: number;
  last_checked_at: string | null;
  created_at: string;
}

export interface Check {
  id: string;
  monitor_id: string;
  status_code: number | null;
  response_ms: number | null;
  ok: boolean;
  error: string | null;
  checked_at: string;
}

export interface Incident {
  id: string;
  monitor_id: string;
  started_at: string;
  resolved_at: string | null;
}
