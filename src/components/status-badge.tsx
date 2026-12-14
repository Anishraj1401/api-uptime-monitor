import type { MonitorStatus } from "@/types/database";

const STATUS_STYLES: Record<
  MonitorStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  up: {
    label: "Up",
    badgeClass:
      "bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-500/30",
    dotClass: "bg-emerald-500",
  },
  down: {
    label: "Down",
    badgeClass:
      "bg-red-50 text-red-700 ring-red-600/20 dark:bg-red-950/60 dark:text-red-300 dark:ring-red-500/30",
    dotClass: "bg-red-500",
  },
  pending: {
    label: "Pending",
    badgeClass:
      "bg-zinc-100 text-zinc-700 ring-zinc-500/20 dark:bg-zinc-800 dark:text-zinc-300 dark:ring-zinc-600/30",
    dotClass: "bg-zinc-400",
  },
};

export function StatusBadge({ status }: { status: MonitorStatus }) {
  const style = STATUS_STYLES[status] ?? STATUS_STYLES.pending;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${style.badgeClass}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dotClass}`} />
      {style.label}
    </span>
  );
}
