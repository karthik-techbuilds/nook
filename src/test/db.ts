// Throwaway users for database tests. Each run creates its own accounts and
// deletes them afterwards (deleting a user cascades to everything they own),
// so tests never touch real accounts such as dev_me.
import { randomBytes, randomInt } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const env = process.env;
export const dbTestsEnabled = Boolean(env.NEXT_PUBLIC_SUPABASE_URL && env.SUPABASE_SECRET_KEY);

export type TestUser = { client: SupabaseClient; id: string; username: string };

export function adminClient() {
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL!, env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
}

export async function createTestUser(displayName: string): Promise<TestUser> {
  const admin = adminClient();
  const username = `t_${randomBytes(5).toString("hex")}`;
  const email = `${username}@users.habit-tracker.app`;
  const pin = String(randomInt(0, 1_000_000)).padStart(6, "0");

  const { data, error } = await admin.auth.admin.createUser({ email, password: pin, email_confirm: true });
  if (error) throw error;
  await admin.from("profiles").update({ display_name: displayName }).eq("id", data.user.id);

  const client = createClient(env.NEXT_PUBLIC_SUPABASE_URL!, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });
  const signIn = await client.auth.signInWithPassword({ email, password: pin });
  if (signIn.error) throw signIn.error;
  return { client, id: data.user.id, username };
}

// Spaces they created are deleted too, since spaces outlive their creator.
export async function deleteTestUsers(users: (TestUser | undefined)[]) {
  const admin = adminClient();
  const ids = users.filter(Boolean).map((u) => u!.id);
  if (!ids.length) return;
  await admin.from("groups").delete().in("created_by", ids);
  for (const id of ids) await admin.auth.admin.deleteUser(id);
}
