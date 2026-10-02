"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/session";

// Any member of a space may tick its groceries and prep (RLS checks membership).
const stamp = (on: boolean, userId: string) => ({
  by: on ? userId : null,
  at: on ? new Date().toISOString() : null,
});

export async function setGrocery(itemId: string, checked: boolean) {
  const { supabase, userId } = await requireUser();
  const { by, at } = stamp(checked, userId);
  const { error } = await supabase.from("grocery_items").update({ checked_by: by, checked_at: at }).eq("id", itemId);
  if (error) throw new Error(error.message);
  revalidatePath("/meals");
}

export async function setPrep(taskId: string, done: boolean) {
  const { supabase, userId } = await requireUser();
  const { by, at } = stamp(done, userId);
  const { error } = await supabase.from("prep_tasks").update({ done_by: by, done_at: at }).eq("id", taskId);
  if (error) throw new Error(error.message);
  revalidatePath("/meals");
}

// "Start fresh" for a new week: untick everything in this plan's list.
export async function resetList(table: "grocery_items" | "prep_tasks", scopeId: string) {
  const { supabase } = await requireUser();
  const cleared =
    table === "grocery_items" ? { checked_by: null, checked_at: null } : { done_by: null, done_at: null };
  const { error } = await supabase.from(table).update(cleared).eq("scope_id", scopeId);
  if (error) throw new Error(error.message);
  revalidatePath("/meals");
}
