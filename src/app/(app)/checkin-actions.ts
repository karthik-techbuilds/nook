"use server";

import { revalidatePath } from "next/cache";
import { addDays } from "@/lib/dates";
import { loadProfile, todayFor } from "@/lib/checkins";
import { requireUser } from "@/lib/session";

// Check-ins can be changed for today and yesterday only.
async function checkDate(date: string) {
  const { supabase, userId } = await requireUser();
  const today = todayFor(await loadProfile(supabase, userId));
  if (date !== today && date !== addDays(today, -1)) throw new Error("Only today and yesterday can be changed.");
  return { supabase, userId, today };
}

const done = () => revalidatePath("/", "layout");

// status null removes your tick.
export async function setCheck(habitId: string, date: string, status: "done" | "scaled" | null) {
  const { supabase, userId } = await checkDate(date);
  const { error } = status
    ? await supabase
        .from("habit_logs")
        .upsert(
          { habit_id: habitId, user_id: userId, date, status, value: null, updated_at: new Date().toISOString() },
          { onConflict: "habit_id,user_id,date" },
        )
    : await supabase.from("habit_logs").delete().eq("habit_id", habitId).eq("user_id", userId).eq("date", date);
  if (error) throw new Error(error.message);
  done();
}

// Count habits: reaching the target is done, anything above zero keeps the streak as scaled.
export async function setCount(habitId: string, date: string, value: number) {
  const { supabase, userId } = await checkDate(date);
  const { data: habit } = await supabase.from("habits").select("measure").eq("id", habitId).single();
  const target = (habit?.measure as { target?: number } | null)?.target ?? 1;
  const v = Math.max(0, Math.min(99, Math.round(value)));
  const { error } =
    v === 0
      ? await supabase.from("habit_logs").delete().eq("habit_id", habitId).eq("user_id", userId).eq("date", date)
      : await supabase.from("habit_logs").upsert(
          { habit_id: habitId, user_id: userId, date, status: v >= target ? "done" : "scaled", value: v, updated_at: new Date().toISOString() },
          { onConflict: "habit_id,user_id,date" },
        );
  if (error) throw new Error(error.message);
  done();
}

export async function saveDayLog(date: string, fields: { energy?: number | null; sleepHours?: number | null }) {
  const { supabase, userId } = await checkDate(date);
  const row: Record<string, unknown> = { user_id: userId, date, updated_at: new Date().toISOString() };
  if (fields.energy !== undefined) row.energy = fields.energy;
  if (fields.sleepHours !== undefined) row.sleep_hours = fields.sleepHours;
  const { error } = await supabase.from("day_logs").upsert(row, { onConflict: "user_id,date" });
  if (error) throw new Error(error.message);
  done();
}

export async function joinHabit(habitId: string) {
  const { supabase, userId } = await requireUser();
  const { error } = await supabase.from("habit_participants").insert({ habit_id: habitId, user_id: userId });
  if (error && error.code !== "23505") throw new Error(error.message);
  done();
}

export async function leaveHabit(habitId: string) {
  const { supabase, userId } = await requireUser();
  const { error } = await supabase.from("habit_participants").delete().eq("habit_id", habitId).eq("user_id", userId);
  if (error) throw new Error(error.message);
  done();
}

export type PauseState = { error?: string };

// habitId empty = pause everything (travel, illness).
export async function addPause(_: PauseState, formData: FormData): Promise<PauseState> {
  const { supabase, userId } = await requireUser();
  const habitId = String(formData.get("habitId") ?? "") || null;
  const startsOn = String(formData.get("startsOn") ?? "");
  const endsOn = String(formData.get("endsOn") ?? "");
  const reason = String(formData.get("reason") ?? "").trim() || null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startsOn) || !/^\d{4}-\d{2}-\d{2}$/.test(endsOn)) return { error: "Pick both dates." };
  if (endsOn < startsOn) return { error: "The end date is before the start." };

  const { error } = await supabase.from("habit_pauses").insert({ user_id: userId, habit_id: habitId, starts_on: startsOn, ends_on: endsOn, reason });
  if (error) return { error: error.message };
  done();
  return {};
}

// Ending a pause early keeps the days already paused; a future pause is just removed.
export async function endPause(pauseId: string) {
  const { supabase, userId } = await requireUser();
  const today = todayFor(await loadProfile(supabase, userId));
  const { data: pause } = await supabase.from("habit_pauses").select("starts_on").eq("id", pauseId).single();
  if (!pause) return;
  const { error } =
    pause.starts_on < today
      ? await supabase.from("habit_pauses").update({ ends_on: addDays(today, -1) }).eq("id", pauseId)
      : await supabase.from("habit_pauses").delete().eq("id", pauseId);
  if (error) throw new Error(error.message);
  done();
}

export type NotesState = { error?: string; saved?: number };

// A habit's notes, written in the app. A later import keeps them unless the plan sets notes itself.
export async function saveHabitNotes(habitId: string, _: NotesState, formData: FormData): Promise<NotesState> {
  const notes = String(formData.get("notes") ?? "").trim() || null;
  if (notes && notes.length > 5000) return { error: "Notes are limited to 5,000 characters." };
  const { supabase } = await requireUser();
  const { error } = await supabase.from("habits").update({ notes, updated_at: new Date().toISOString() }).eq("id", habitId);
  if (error) return { error: error.message };
  done();
  return { saved: Date.now() };
}
