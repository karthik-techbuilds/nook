"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/session";

export type SettingsState = { error?: string; saved?: boolean };

export async function saveProfile(_: SettingsState, formData: FormData): Promise<SettingsState> {
  const displayName = String(formData.get("displayName") ?? "").trim();
  const timezone = String(formData.get("timezone") ?? "");
  const dayStartHour = Number(formData.get("dayStartHour"));

  if (displayName.length < 1 || displayName.length > 40) return { error: "Name: 1–40 characters." };
  if (!Intl.supportedValuesOf("timeZone").includes(timezone)) return { error: "Pick a timezone from the list." };
  if (!Number.isInteger(dayStartHour) || dayStartHour < 0 || dayStartHour > 12) {
    return { error: "Day start must be between midnight and noon." };
  }

  const { supabase, userId } = await requireUser();
  const { error } = await supabase
    .from("profiles")
    .update({ display_name: displayName, timezone, day_start_hour: dayStartHour })
    .eq("id", userId);
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { saved: true };
}
