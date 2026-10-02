"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PIN_RE, USERNAME_RE, normalizeUsername, safeNext, usernameToEmail } from "@/lib/auth";
import { DEV_USERS, devLogin } from "@/lib/dev-login";

export type AuthState = { error?: string };

export async function signIn(_: AuthState, formData: FormData): Promise<AuthState> {
  const username = normalizeUsername(String(formData.get("username") ?? ""));
  const pin = String(formData.get("pin") ?? "");
  if (!USERNAME_RE.test(username) || !PIN_RE.test(pin)) {
    return { error: "Enter your username and 6-digit PIN." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email: usernameToEmail(username), password: pin });
  if (error) return { error: "That username and PIN don't match." };
  redirect(safeNext(formData.get("next")));
}

export async function signUp(_: AuthState, formData: FormData): Promise<AuthState> {
  const username = normalizeUsername(String(formData.get("username") ?? ""));
  const displayName = String(formData.get("displayName") ?? "").trim();
  const pin = String(formData.get("pin") ?? "");
  if (!USERNAME_RE.test(username)) {
    return { error: "Username: 3–20 characters, using a–z, 0–9, dot or underscore." };
  }
  if (displayName.length < 1 || displayName.length > 40) return { error: "Add a name (up to 40 characters)." };
  if (!PIN_RE.test(pin)) return { error: "PIN must be exactly 6 digits." };
  if (pin !== formData.get("pin2")) return { error: "The two PINs don't match." };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({ email: usernameToEmail(username), password: pin });
  if (error) {
    if (error.code === "user_already_exists") return { error: "That username is taken." };
    if (error.code === "signup_disabled") return { error: "Sign-ups are closed for now." };
    return { error: error.message };
  }
  if (!data.session) {
    return { error: "Account created but not signed in. In Supabase, turn “Confirm email” off." };
  }

  await supabase.from("profiles").update({ display_name: displayName }).eq("id", data.user!.id);
  redirect(safeNext(formData.get("next")));
}

// Settings → "Switch test user". Refuses to run outside dev auto-login.
export async function devSwitchUser(username: string) {
  if (!devLogin || !DEV_USERS.includes(username)) throw new Error("Dev login is off");
  const supabase = await createClient();
  await supabase.auth.signOut();
  const { error } = await supabase.auth.signInWithPassword({
    email: usernameToEmail(username),
    password: devLogin.pin,
  });
  if (error) throw new Error(error.message);
  redirect("/");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
