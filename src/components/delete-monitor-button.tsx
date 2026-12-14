"use client";

import { useState, useTransition } from "react";
import { deleteMonitorAction } from "@/app/dashboard/actions";

interface DeleteMonitorButtonProps {
  monitorId: string;
  monitorName: string;
  redirectOnDelete?: boolean;
  variant?: "inline" | "danger-panel";
}

export function DeleteMonitorButton({
  monitorId,
  monitorName,
  redirectOnDelete = false,
  variant = "inline",
}: DeleteMonitorButtonProps) {
  const [isConfirming, setIsConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleDelete() {
    setError(null);
    startTransition(async () => {
      const result = await deleteMonitorAction(monitorId, redirectOnDelete);
      if (result?.error) {
        setError(result.error);
      } else {
        setIsConfirming(false);
      }
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setIsConfirming(true)}
        className={
          variant === "danger-panel"
            ? "inline-flex items-center justify-center rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-red-700"
            : "inline-flex items-center justify-center rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 transition hover:bg-red-50 dark:border-red-900/60 dark:text-red-300 dark:hover:bg-red-950/50"
        }
      >
        Delete
      </button>

      {isConfirming && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={`delete-title-${monitorId}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl dark:border-zinc-800 dark:bg-zinc-900">
            <h2
              id={`delete-title-${monitorId}`}
              className="text-lg font-semibold tracking-tight"
            >
              Delete monitor?
            </h2>
            <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
              This will permanently delete{" "}
              <span className="font-medium text-zinc-900 dark:text-zinc-100">
                {monitorName}
              </span>{" "}
              and all of its check history and incidents.
            </p>

            {error && (
              <div
                role="alert"
                className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
              >
                {error}
              </div>
            )}

            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={isPending}
                onClick={() => {
                  setIsConfirming(false);
                  setError(null);
                }}
                className="rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-100 disabled:opacity-60 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={handleDelete}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isPending ? "Deleting..." : "Yes, delete monitor"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
