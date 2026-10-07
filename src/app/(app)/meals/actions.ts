"use server";

import { revalidatePath } from "next/cache";
import { WEEKDAYS } from "@/lib/plan/schema";
import { field, scopeColumns } from "@/lib/scope";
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

// `added` is the success stamp for both adding and saving an edit.
export type AddState = { error?: string; added?: number };

// Adding by hand needs a plan row for the scope (it owns the meal slots and
// what the Meals page lists). Import creates one; here it's made on first add.
async function scopeFor(form: FormData) {
  const { supabase, userId } = await requireUser();
  const scope = scopeColumns(String(form.get("where") ?? "me"), userId);
  const scopeId = scope.group_id ?? userId;
  const { data: plan } = await supabase.from("plans").select("id").eq("scope_id", scopeId).maybeSingle();
  if (!plan) {
    const { error } = await supabase.from("plans").insert({ ...scope, name: "Meals" });
    if (error) throw new Error(error.message);
  }
  return { supabase, scope, scopeId };
}

const count = async (q: PromiseLike<{ count: number | null }>) => (await q).count ?? 0;
const isDay = (d: string) => (WEEKDAYS as readonly string[]).includes(d);

function readMeal(form: FormData) {
  const title = field(form, "title");
  const slot = field(form, "slot");
  const weekday = String(form.get("weekday") ?? "");
  if (!title) return { error: "Write what's on the menu." };
  if (title.length > 120) return { error: "Keep it under 120 characters. Details can go in notes." };
  if (!slot || slot.length > 30) return { error: "Pick a meal, like lunch." };
  if (!isDay(weekday)) return { error: "Pick a day." };
  return { title, slot, weekday };
}

function readPrep(form: FormData) {
  const title = field(form, "title");
  const day = field(form, "day");
  const minutes = field(form, "minutes");
  if (!title) return { error: "Write the prep step." };
  if (title.length > 160) return { error: "Keep it under 160 characters. Details can go in notes." };
  if (day && !isDay(day)) return { error: "Pick a day." };
  if (minutes && !/^\d{1,3}$/.test(minutes)) return { error: "Minutes should be a whole number." };
  return { title, day, minutes: minutes ? Number(minutes) : null };
}

function readGrocery(form: FormData) {
  const name = field(form, "name");
  if (!name) return { error: "Write what to buy." };
  if (name.length > 120) return { error: "Keep it under 120 characters." };
  return { name, qty: field(form, "qty"), category: field(form, "category") };
}

const saved = (): AddState => {
  revalidatePath("/meals");
  return { added: Date.now() };
};

export async function addMeal(_: AddState, form: FormData): Promise<AddState> {
  const r = readMeal(form);
  if ("error" in r) return r;
  const { supabase, scope, scopeId } = await scopeFor(form);
  const sort = await count(
    supabase.from("meal_slots").select("id", { count: "exact", head: true }).eq("scope_id", scopeId).eq("weekday", r.weekday).eq("slot", r.slot),
  );
  const { error } = await supabase.from("meal_slots").insert({ ...scope, ...r, sort });
  return error ? { error: error.message } : saved();
}

export async function addPrep(_: AddState, form: FormData): Promise<AddState> {
  const r = readPrep(form);
  if ("error" in r) return r;
  const { supabase, scope, scopeId } = await scopeFor(form);
  const sort = await count(supabase.from("prep_tasks").select("id", { count: "exact", head: true }).eq("scope_id", scopeId));
  const { error } = await supabase.from("prep_tasks").insert({ ...scope, ...r, sort });
  return error ? { error: error.message } : saved();
}

export async function addGrocery(_: AddState, form: FormData): Promise<AddState> {
  const r = readGrocery(form);
  if ("error" in r) return r;
  const { supabase, scope, scopeId } = await scopeFor(form);
  const sort = await count(supabase.from("grocery_items").select("id", { count: "exact", head: true }).eq("scope_id", scopeId));
  const { error } = await supabase.from("grocery_items").insert({ ...scope, ...r, sort });
  return error ? { error: error.message } : saved();
}

export async function updateMeal(id: string, _: AddState, form: FormData): Promise<AddState> {
  const r = readMeal(form);
  if ("error" in r) return r;
  const { supabase } = await requireUser();
  const { error } = await supabase.from("meal_slots").update(r).eq("id", id);
  return error ? { error: error.message } : saved();
}

export async function updatePrep(id: string, _: AddState, form: FormData): Promise<AddState> {
  const r = readPrep(form);
  if ("error" in r) return r;
  const { supabase } = await requireUser();
  const { error } = await supabase.from("prep_tasks").update(r).eq("id", id);
  return error ? { error: error.message } : saved();
}

export async function updateGrocery(id: string, _: AddState, form: FormData): Promise<AddState> {
  const r = readGrocery(form);
  if ("error" in r) return r;
  const { supabase } = await requireUser();
  const { error } = await supabase.from("grocery_items").update(r).eq("id", id);
  return error ? { error: error.message } : saved();
}

export async function deleteRow(table: "meal_slots" | "prep_tasks" | "grocery_items", id: string) {
  const { supabase } = await requireUser();
  const { error } = await supabase.from(table).delete().eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/meals");
}
