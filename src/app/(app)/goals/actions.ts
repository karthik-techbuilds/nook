"use server";

import { revalidatePath } from "next/cache";
import { field, isDate, scopeColumns } from "@/lib/scope";
import { requireUser } from "@/lib/session";
import { goalKey } from "@/lib/todos";

export type GoalState = { error?: string; saved?: number };

const done = () => revalidatePath("/", "layout");

// New goal when id is null. Habits are picked from the goal's own scope.
export async function saveGoal(id: string | null, _: GoalState, form: FormData): Promise<GoalState> {
  const title = field(form, "title");
  const by = field(form, "by");
  if (!title) return { error: "Name the goal." };
  if (title.length > 120) return { error: "Keep the name short. The detail can go in notes." };
  if (by && !isDate(by)) return { error: "Pick a date." };
  const fields = {
    title,
    target_date: by,
    notes: field(form, "notes"),
    habit_keys: form.getAll("habits").map(String).filter(Boolean),
    updated_at: new Date().toISOString(),
  };

  const { supabase, userId } = await requireUser();
  if (id) {
    const { error } = await supabase.from("goals").update(fields).eq("id", id);
    if (error) return { error: error.message };
  } else {
    const scope = scopeColumns(String(form.get("where") ?? "me"), userId);
    const scopeId = scope.group_id ?? userId;
    const taken = (await supabase.from("goals").select("key").eq("scope_id", scopeId)).data ?? [];
    const { error } = await supabase.from("goals").insert({
      ...scope,
      ...fields,
      key: goalKey(title, taken.map((g) => g.key)),
      sort: taken.length,
      created_by: userId,
    });
    if (error) return { error: error.message };
  }
  done();
  return { saved: Date.now() };
}

export async function setGoalDone(id: string, isDone: boolean) {
  const { supabase } = await requireUser();
  const { error } = await supabase.from("goals").update({ done_at: isDone ? new Date().toISOString() : null }).eq("id", id);
  if (error) throw new Error(error.message);
  done();
}

export async function deleteGoal(id: string) {
  const { supabase } = await requireUser();
  const { error } = await supabase.from("goals").delete().eq("id", id);
  if (error) throw new Error(error.message);
  done();
}
