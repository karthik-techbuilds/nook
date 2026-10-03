"use server";

import { revalidatePath } from "next/cache";
import { field, isDate, scopeColumns } from "@/lib/scope";
import { requireUser } from "@/lib/session";

export type TodoState = { error?: string; added?: number };

const done = () => revalidatePath("/", "layout");

function read(form: FormData) {
  const title = field(form, "title");
  const due = field(form, "due");
  if (!title) return { error: "Write what needs doing." };
  if (title.length > 200) return { error: "Keep it under 200 characters. Details can go in notes." };
  if (due && !isDate(due)) return { error: "Pick a date." };
  return { title, due, notes: field(form, "notes"), goal: field(form, "goal") };
}

export async function addTodo(_: TodoState, form: FormData): Promise<TodoState> {
  const r = read(form);
  if ("error" in r) return r;
  const { supabase, userId } = await requireUser();
  const { error } = await supabase.from("todos").insert({
    ...scopeColumns(String(form.get("where") ?? "me"), userId),
    title: r.title,
    due_on: r.due,
    notes: r.notes,
    goal_key: r.goal,
    created_by: userId,
  });
  if (error) return { error: error.message };
  done();
  return { added: Date.now() };
}

export async function updateTodo(id: string, _: TodoState, form: FormData): Promise<TodoState> {
  const r = read(form);
  if ("error" in r) return r;
  const { supabase } = await requireUser();
  const { error } = await supabase.from("todos").update({ title: r.title, due_on: r.due, notes: r.notes }).eq("id", id);
  if (error) return { error: error.message };
  done();
  return {};
}

export async function setTodoDone(id: string, isDone: boolean) {
  const { supabase, userId } = await requireUser();
  const { error } = await supabase
    .from("todos")
    .update({ done_by: isDone ? userId : null, done_at: isDone ? new Date().toISOString() : null })
    .eq("id", id);
  if (error) throw new Error(error.message);
  done();
}

export async function deleteTodo(id: string) {
  const { supabase } = await requireUser();
  const { error } = await supabase.from("todos").delete().eq("id", id);
  if (error) throw new Error(error.message);
  done();
}
