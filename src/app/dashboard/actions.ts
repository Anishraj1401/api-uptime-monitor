"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  isValidUuid,
  MAX_MONITORS_PER_USER,
  validateMonitorInput,
} from "@/lib/validation/monitor";

export interface MonitorFormState {
  error?: string;
}

export async function createMonitorAction(
  _prevState: MonitorFormState,
  formData: FormData
): Promise<MonitorFormState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const parsed = await validateMonitorInput(formData);
  if (!parsed.ok) {
    return { error: parsed.error };
  }

  const { count, error: countError } = await supabase
    .from("monitors")
    .select("*", { count: "exact", head: true })
    .eq("user_id", user.id);

  if (countError) {
    return { error: "Could not verify your monitor quota. Please try again." };
  }

  if ((count ?? 0) >= MAX_MONITORS_PER_USER) {
    return {
      error: `You have reached the limit of ${MAX_MONITORS_PER_USER} monitors. Delete one before adding another.`,
    };
  }

  const { error: insertError } = await supabase.from("monitors").insert({
    user_id: user.id,
    name: parsed.data.name,
    url: parsed.data.url,
    interval_minutes: parsed.data.interval_minutes,
  });

  if (insertError) {
    if (insertError.message.includes("Monitor limit of 10")) {
      return {
        error: `You have reached the limit of ${MAX_MONITORS_PER_USER} monitors. Delete one before adding another.`,
      };
    }
    return { error: insertError.message };
  }

  revalidatePath("/dashboard");
  redirect("/dashboard");
}

export async function updateMonitorAction(
  monitorId: string,
  _prevState: MonitorFormState,
  formData: FormData
): Promise<MonitorFormState> {
  if (!isValidUuid(monitorId)) {
    return { error: "Invalid monitor ID." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const parsed = await validateMonitorInput(formData);
  if (!parsed.ok) {
    return { error: parsed.error };
  }

  const { data: existing, error: fetchError } = await supabase
    .from("monitors")
    .select("id, url")
    .eq("id", monitorId)
    .eq("user_id", user.id)
    .single();

  if (fetchError || !existing) {
    return { error: "Monitor not found." };
  }

  const urlChanged = existing.url !== parsed.data.url;

  const { error: updateError } = await supabase
    .from("monitors")
    .update({
      name: parsed.data.name,
      url: parsed.data.url,
      interval_minutes: parsed.data.interval_minutes,
      ...(urlChanged
        ? {
            status: "pending",
            consecutive_failures: 0,
            last_checked_at: null,
          }
        : {}),
    })
    .eq("id", monitorId)
    .eq("user_id", user.id);

  if (updateError) {
    return { error: updateError.message };
  }

  revalidatePath("/dashboard");
  redirect("/dashboard");
}

export async function deleteMonitorAction(
  monitorId: string,
  shouldRedirect = false
): Promise<{ error?: string }> {
  if (!isValidUuid(monitorId)) {
    return { error: "Invalid monitor ID." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { error } = await supabase
    .from("monitors")
    .delete()
    .eq("id", monitorId)
    .eq("user_id", user.id);

  if (error) {
    return { error: error.message };
  }

  revalidatePath("/dashboard");

  if (shouldRedirect) {
    redirect("/dashboard");
  }

  return {};
}
