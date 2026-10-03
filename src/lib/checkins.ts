import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, localDate, weekdayOf } from "./dates";
import { scheduleSchema, type Measure, type Schedule, type Weekday } from "./plan/schema";
import { computeStreak, dayStates, type DayState, type LogStatus, type Range, type StreakResult } from "./streaks";

const HISTORY_DAYS = 400;

export type HabitView = {
  id: string;
  key: string;
  name: string;
  protected: boolean;
  time: string | null;
  minimum: string | null;
  notes: string | null;
  dayNotes: Partial<Record<Weekday, string>>;
  startsOn: string | null; // set when the plan (or the habit's fromWeek) starts after the habit was added
  measure: Measure;
  schedule: Schedule;
  completion: "each" | "any";
  space: { id: string; name: string } | null;
  tracking: boolean; // shared "each" habit: you take part
  participants: number;
  log: { status: LogStatus; value: number | null } | null; // yours on the viewed day
  doneBy: string | null; // "any" habit ticked by someone else on the viewed day
  streak: StreakResult;
  calendar: { date: string; state: DayState }[];
  pauses: (Range & { id: string; habitId: string | null })[];
};

export type Profile = { timezone: string; dayStartHour: number; displayName: string | null };

export async function loadProfile(supabase: SupabaseClient, userId: string): Promise<Profile> {
  const { data } = await supabase.from("profiles").select("timezone, day_start_hour, display_name").eq("id", userId).single();
  return {
    timezone: data?.timezone ?? "Asia/Kolkata",
    dayStartHour: data?.day_start_hour ?? 4,
    displayName: data?.display_name ?? null,
  };
}

export const todayFor = (p: Profile) => localDate(new Date(), p.timezone, p.dayStartHour);

// Every live habit you can see, with your ticks, streaks and calendar.
// Streaks are always as of today; `viewDate` (today or yesterday) picks which day's tick to show.
export async function loadHabits(
  supabase: SupabaseClient,
  userId: string,
  profile: Profile,
  viewDate: string,
  calendarDays = 0,
): Promise<HabitView[]> {
  const today = todayFor(profile);
  const { data: habits } = await supabase
    .from("habits")
    .select("id, key, name, schedule, time_of_day, minimum, protected, completion, measure, day_notes, from_week, notes, sort, created_at, scope_id, group_id, groups(id, name), habit_participants(user_id)")
    .is("archived_at", null)
    .order("protected", { ascending: false })
    .order("time_of_day", { nullsFirst: false })
    .order("sort");
  if (!habits?.length) return [];

  const ids = habits.map((h) => h.id);
  const [{ data: logs }, { data: pauses }, { data: people }, { data: plans }] = await Promise.all([
    supabase
      .from("habit_logs")
      .select("habit_id, user_id, date, status, value")
      .in("habit_id", ids)
      .gte("date", addDays(today, -HISTORY_DAYS)),
    supabase.from("habit_pauses").select("id, habit_id, starts_on, ends_on").eq("user_id", userId).gte("ends_on", addDays(today, -HISTORY_DAYS)),
    supabase.from("profiles").select("id, display_name"),
    supabase.from("plans").select("scope_id, starts_on"),
  ]);
  const nameOf = new Map((people ?? []).map((p) => [p.id, p.display_name ?? "someone"]));
  const planStart = new Map((plans ?? []).map((p) => [p.scope_id, p.starts_on as string | null]));

  return habits.map((h) => {
    const completion = h.completion as "each" | "any";
    const shared = completion === "any" && h.group_id;
    // Your streak uses your ticks; an "anyone counts" habit uses everyone's.
    const relevant = (logs ?? []).filter((l) => l.habit_id === h.id && (shared || l.user_id === userId));
    const byDate = new Map<string, LogStatus>();
    for (const l of relevant) if (byDate.get(l.date) !== "done") byDate.set(l.date, l.status);

    const myPauses = (pauses ?? [])
      .filter((p) => p.habit_id === null || p.habit_id === h.id)
      .map((p) => ({ id: p.id, habitId: p.habit_id, startsOn: p.starts_on, endsOn: p.ends_on }));
    const schedule = scheduleSchema.catch("daily").parse(h.schedule);
    // History starts when the habit was added, or earlier if you've backfilled a tick.
    const created = localDate(new Date(h.created_at), profile.timezone, profile.dayStartHour);
    const earliestTick = [...byDate.keys()].sort()[0];
    const added = earliestTick && earliestTick < created ? earliestTick : created;
    // A plan that starts later (or a habit from a later plan week) starts it then: nothing before is
    // due. Ticking it earlier counts as starting early.
    const start = habitStart(planStart.get(h.scope_id) ?? null, h.from_week);
    const startsOn = start && start > added && !(earliestTick && earliestTick < start) ? start : null;
    const input = { schedule, logs: byDate, pauses: myPauses, startedOn: startsOn ?? added, today };
    const mine = relevant.find((l) => l.user_id === userId && l.date === viewDate);
    const theirs = shared ? relevant.find((l) => l.user_id !== userId && l.date === viewDate) : undefined;
    const space = Array.isArray(h.groups) ? h.groups[0] : h.groups;

    return {
      id: h.id,
      key: h.key,
      name: h.name,
      protected: h.protected,
      time: h.time_of_day,
      minimum: h.minimum,
      notes: h.notes,
      dayNotes: (h.day_notes ?? {}) as HabitView["dayNotes"],
      startsOn,
      measure: (h.measure ?? { type: "check" }) as Measure,
      schedule,
      completion,
      space: space ? { id: space.id, name: space.name } : null,
      tracking: h.habit_participants.some((p: { user_id: string }) => p.user_id === userId),
      participants: h.habit_participants.length,
      log: mine ? { status: mine.status, value: mine.value } : null,
      doneBy: theirs ? nameOf.get(theirs.user_id) ?? "someone" : null,
      streak: computeStreak(input),
      calendar: calendarDays ? dayStates(input, calendarDays) : [],
      pauses: myPauses,
    };
  });
}

// Week 1 begins on the plan's start date; fromWeek 3 begins two weeks later.
export function habitStart(planStartsOn: string | null, fromWeek: number | null): string | null {
  if (!planStartsOn) return null;
  return addDays(planStartsOn, ((fromWeek ?? 1) - 1) * 7);
}

export const hasStarted = (h: HabitView, d: string) => !h.startsOn || d >= h.startsOn;

// Whether a habit belongs on your check-in list at all.
export const isYours = (h: HabitView) => !h.space || h.completion === "any" || h.tracking;

export const isPausedOn = (h: HabitView, d: string) => h.pauses.some((p) => d >= p.startsOn && d <= p.endsOn);

export const isDueOn = (h: HabitView, d: string) =>
  hasStarted(h, d) && (h.schedule === "daily" || "perWeek" in h.schedule || h.schedule.days.includes(weekdayOf(d)));
