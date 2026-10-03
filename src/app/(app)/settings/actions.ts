"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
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

export type DeleteState = { error?: string };

// Typing your username confirms it. Spaces you share carry on without you.
export async function deleteAccount(_: DeleteState, formData: FormData): Promise<DeleteState> {
  const { supabase, userId } = await requireUser();
  const { data: profile } = await supabase.from("profiles").select("username").eq("id", userId).single();
  const typed = String(formData.get("confirm") ?? "").trim().replace(/^@/, "").toLowerCase();
  if (!profile?.username || typed !== profile.username) return { error: `Type your username, ${profile?.username ?? ""}, to confirm.` };

  const { error } = await supabase.rpc("delete_my_account");
  if (error) return { error: `Couldn't delete your account: ${error.message}` };
  // The account is gone, so only the cookies on this device are left to clear.
  await supabase.auth.signOut({ scope: "local" });
  redirect("/login?deleted=1");
}
