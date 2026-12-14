"use client";

import Link from "next/link";
import { useActionState } from "react";
import type { MonitorFormState } from "@/app/dashboard/actions";

const INTERVAL_OPTIONS = [1, 5, 10, 15, 30, 60] as const;

interface MonitorFormProps {
  mode: "create" | "edit";
  action: (
    prevState: MonitorFormState,
    formData: FormData
  ) => Promise<MonitorFormState>;
  defaultValues?: {
    name: string;
    url: string;
    interval_minutes: number;
  };
}

const initialState: MonitorFormState = {};

export function MonitorForm({ mode, action, defaultValues }: MonitorFormProps) {
  const [state, formAction, isPending] = useActionState(action, initialState);
  const isEdit = mode === "edit";

  return (
    <form action={formAction} className="space-y-5">
      {state.error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
        >
          {state.error}
        </div>
      )}

      <div>
        <label
          htmlFor="name"
          className="block text-sm font-medium text-zinc-700 dark:text-zinc-300"
        >
          Monitor name
        </label>
        <input
          id="name"
          name="name"
          type="text"
          required
          maxLength={100}
          defaultValue={defaultValues?.name ?? ""}
          placeholder="Production API Health"
          className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:focus:border-zinc-400"
        />
      </div>

      <div>
        <label
          htmlFor="url"
          className="block text-sm font-medium text-zinc-700 dark:text-zinc-300"
        >
          Endpoint URL
        </label>
        <input
          id="url"
          name="url"
          type="url"
          required
          maxLength={2048}
          defaultValue={defaultValues?.url ?? ""}
          placeholder="https://api.example.com/health"
          className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:focus:border-zinc-400"
        />
        <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">
          Must be a public http:// or https:// endpoint (localhost and private
          IPs are blocked).
        </p>
      </div>

      <div>
        <label
          htmlFor="interval_minutes"
          className="block text-sm font-medium text-zinc-700 dark:text-zinc-300"
        >
          Check interval
        </label>
        <select
          id="interval_minutes"
          name="interval_minutes"
          defaultValue={String(defaultValues?.interval_minutes ?? 5)}
          className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:focus:border-zinc-400"
        >
          {INTERVAL_OPTIONS.map((minutes) => (
            <option key={minutes} value={minutes}>
              Every {minutes} {minutes === 1 ? "minute" : "minutes"}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:items-center sm:justify-end">
        <Link
          href="/dashboard"
          className="inline-flex items-center justify-center rounded-lg border border-zinc-300 px-4 py-2.5 text-sm font-medium text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
        >
          Cancel
        </Link>
        <button
          type="submit"
          disabled={isPending}
          className="inline-flex items-center justify-center rounded-lg bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
        >
          {isPending
            ? isEdit
              ? "Saving changes..."
              : "Creating monitor..."
            : isEdit
              ? "Save changes"
              : "Create monitor"}
        </button>
      </div>
    </form>
  );
}
