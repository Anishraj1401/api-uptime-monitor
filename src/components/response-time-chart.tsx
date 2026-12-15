"use client";

import { useSyncExternalStore } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export interface ChartPoint {
  id: string;
  checkedAt: string;
  label: string;
  responseMs: number | null;
  ok: boolean;
  statusCode: number | null;
  error: string | null;
}

const emptySubscribe = () => () => {};

function useIsClient(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: ChartPoint }>;
}

function ResponseTooltip({ active, payload }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  const formattedTime = new Date(point.checkedAt).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

  return (
    <div className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs shadow-md dark:border-zinc-700 dark:bg-zinc-900">
      <p className="font-medium text-zinc-900 dark:text-zinc-100">
        {formattedTime}
      </p>
      <p className="mt-1 text-zinc-600 dark:text-zinc-300">
        Response:{" "}
        <span className="font-semibold text-zinc-900 dark:text-zinc-100">
          {point.responseMs !== null ? `${point.responseMs} ms` : "—"}
        </span>
      </p>
      <p
        className={
          point.ok
            ? "mt-0.5 font-medium text-emerald-600 dark:text-emerald-400"
            : "mt-0.5 font-medium text-red-600 dark:text-red-400"
        }
      >
        {point.ok
          ? `Up (HTTP ${point.statusCode ?? 200})`
          : `Down (${point.error ?? (point.statusCode ? `HTTP ${point.statusCode}` : "Failed")})`}
      </p>
    </div>
  );
}

export function ResponseTimeChart({ data }: { data: ChartPoint[] }) {
  const isClient = useIsClient();
  const chartData = data.filter((point) => point.responseMs !== null);

  if (chartData.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-xl border border-dashed border-zinc-300 text-sm text-zinc-500 dark:border-zinc-700 dark:text-zinc-400">
        No response-time checks recorded in the last 24 hours yet.
      </div>
    );
  }

  if (!isClient) {
    return (
      <div className="h-72 w-full animate-pulse rounded-xl bg-zinc-100 dark:bg-zinc-800/60" />
    );
  }

  return (
    <div className="h-72 w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={chartData}
          margin={{ top: 10, right: 12, left: -12, bottom: 0 }}
        >
          <defs>
            <linearGradient id="responseFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#10b981" stopOpacity={0.3} />
              <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid
            strokeDasharray="3 3"
            stroke="#71717a"
            strokeOpacity={0.2}
          />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: "#71717a" }}
            tickLine={false}
            axisLine={false}
            minTickGap={24}
          />
          <YAxis
            tick={{ fontSize: 11, fill: "#71717a" }}
            tickLine={false}
            axisLine={false}
            unit=" ms"
            width={58}
          />
          <Tooltip content={<ResponseTooltip />} />
          <Area
            type="monotone"
            dataKey="responseMs"
            stroke="#10b981"
            strokeWidth={2}
            fill="url(#responseFill)"
            dot={false}
            activeDot={{ r: 4 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
