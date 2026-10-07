"use server";

import { revalidatePath } from "next/cache";
import { field, scopeColumns } from "@/lib/scope";
import { requireUser } from "@/lib/session";
import { goalKey } from "@/lib/todos";
import { WEEKDAYS } from "@/lib/plan/schema";

export type HabitState = { error?: string; added?: number };

// What the form describes, as the columns a plan import would write.
function read(form: FormData) {
  const name = field(form, "name");
  if (!name) return { error: "Name the habit." };
  if (name.length > 80) return { error: "Keep the name under 80 characters. Details can go in notes." };

  const kind = String(form.get("schedule") ?? "daily");
  const days = WEEKDAYS.filter((d) => form.getAll("days").includes(d));
  const perWeek = Number(form.get("perWeek"));
  if (kind === "days" && !days.length) return { error: "Pick at least one day." };
  if (kind === "perWeek" && !(Number.isInteger(perWeek) && perWeek >= 1 && perWeek <= 7)) return { error: "Pick 1 to 7 times a week." };
  const schedule = kind === "days" ? { days } : kind === "perWeek" ? { perWeek } : "daily";

  const target = Number(form.get("target"));
  if (form.get("measure") === "count" && !(Number.isInteger(target) && target >= 1)) return { error: "Set a target of 1 or more." };
  const unit = field(form, "unit");
  const measure = form.get("measure") === "count" ? { type: "count", target, ...(unit && { unit }) } : { type: "check" };

  const time = field(form, "time");
  if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return { error: "Use a time like 07:45." };

  return { name, schedule, measure, time_of_day: time, minimum: field(form, "minimum") };
}

// A new habit by hand: the same row a plan import would create.
export async function addHabit(_: HabitState, form: FormData): Promise<HabitState> {
  const r = read(form);
  if ("error" in r) return r;
  const { supabase, userId } = await requireUser();
  const scope = scopeColumns(String(form.get("where") ?? "me"), userId);
  const scopeId = scope.group_id ?? userId;
  const taken = (await supabase.from("habits").select("key").eq("scope_id", scopeId)).data ?? [];

  const { data, error } = await supabase
    .from("habits")
    .insert({ ...scope, ...r, key: goalKey(r.name, taken.map((h) => h.key), "habit"), sort: taken.length })
    .select("id")
    .single();
  if (error) return { error: error.message };

  // Shared habits are opt-in; the person adding it tracks it.
  if (scope.group_id) {
    const joined = await supabase.from("habit_participants").insert({ habit_id: data.id, user_id: userId });
    if (joined.error) return { error: joined.error.message };
  }
  revalidatePath("/", "layout");
  return { added: Date.now() };
}

// The key stays the same, so streaks, goals and later imports still match it.
export async function updateHabit(id: string, _: HabitState, form: FormData): Promise<HabitState> {
  const r = read(form);
  if ("error" in r) return r;
  const { supabase } = await requireUser();
  const { error } = await supabase.from("habits").update({ ...r, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { added: Date.now() };
}

// Archived, not deleted: ticks and streak history stay, like a plan import that drops a habit.
export async function archiveHabit(id: string) {
  const { supabase } = await requireUser();
  const { error } = await supabase.from("habits").update({ archived_at: new Date().toISOString() }).eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/", "layout");
}
