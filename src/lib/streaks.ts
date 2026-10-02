import { addDays, weekStart, weekdayOf } from "./dates";
import type { Schedule } from "./plan/schema";

// Streak rules (docs/PLAN.md §2):
// - Only scheduled days count. Unscheduled and paused days are skipped, never missed.
// - done and scaled both keep a streak.
// - Today isn't a miss until it ends.
// - "N times a week" habits count streaks in weeks; paused days lower that week's target.

export type LogStatus = "done" | "scaled";
export type Range = { startsOn: string; endsOn: string };

export type StreakInput = {
  schedule: Schedule;
  logs: Map<string, LogStatus>;
  pauses: Range[];
  startedOn: string; // first day the habit existed; nothing before it is a miss
  today: string;
};

export type StreakResult = {
  current: number;
  best: number;
  unit: "days" | "weeks";
  missedLast: boolean; // the last scheduled day (or week) before today was missed
  scheduledToday: boolean;
  pausedToday: boolean;
  week?: { done: number; target: number };
};

export type DayState = "done" | "scaled" | "missed" | "open" | "paused" | "off" | "before";

const isPaused = (d: string, pauses: Range[]) => pauses.some((p) => d >= p.startsOn && d <= p.endsOn);

export function isScheduled(schedule: Schedule, d: string) {
  if (schedule === "daily" || "perWeek" in schedule) return true;
  return schedule.days.includes(weekdayOf(d));
}

export function computeStreak(input: StreakInput): StreakResult {
  return typeof input.schedule === "object" && "perWeek" in input.schedule
    ? weeklyStreak(input, input.schedule.perWeek)
    : dailyStreak(input);
}

function dailyStreak({ schedule, logs, pauses, startedOn, today }: StreakInput): StreakResult {
  const counts = (d: string) => isScheduled(schedule, d) && !isPaused(d, pauses);

  let current = 0;
  for (let d = today; d >= startedOn; d = addDays(d, -1)) {
    if (!counts(d)) continue;
    if (logs.has(d)) current++;
    else if (d !== today) break;
  }

  let best = 0;
  let run = 0;
  for (let d = startedOn; d <= today; d = addDays(d, 1)) {
    if (!counts(d)) continue;
    if (logs.has(d)) best = Math.max(best, ++run);
    else if (d !== today) run = 0;
  }

  let missedLast = false;
  for (let d = addDays(today, -1); d >= startedOn; d = addDays(d, -1)) {
    if (!counts(d)) continue;
    missedLast = !logs.has(d);
    break;
  }

  return {
    current,
    best,
    unit: "days",
    missedLast,
    scheduledToday: isScheduled(schedule, today),
    pausedToday: isPaused(today, pauses),
  };
}

function weeklyStreak({ logs, pauses, startedOn, today }: StreakInput, perWeek: number): StreakResult {
  // A week's target shrinks to the days actually available (after the start, not paused).
  const week = (start: string) => {
    let available = 0;
    let done = 0;
    for (let i = 0; i < 7; i++) {
      const d = addDays(start, i);
      if (d < startedOn) continue;
      if (!isPaused(d, pauses)) available++;
      if (d <= today && logs.has(d)) done++;
    }
    const target = Math.min(perWeek, available);
    return { done, target, met: target > 0 && done >= target };
  };

  const thisWeek = weekStart(today);
  const firstWeek = weekStart(startedOn);

  let current = 0;
  for (let w = thisWeek; w >= firstWeek; w = addDays(w, -7)) {
    const { target, met } = week(w);
    if (target === 0) continue;
    if (met) current++;
    else if (w !== thisWeek) break;
  }

  let best = 0;
  let run = 0;
  for (let w = firstWeek; w <= thisWeek; w = addDays(w, 7)) {
    const { target, met } = week(w);
    if (target === 0) continue;
    if (met) best = Math.max(best, ++run);
    else if (w !== thisWeek) run = 0;
  }

  let missedLast = false;
  for (let w = addDays(thisWeek, -7); w >= firstWeek; w = addDays(w, -7)) {
    const { target, met } = week(w);
    if (target === 0) continue;
    missedLast = !met;
    break;
  }

  const { done, target } = week(thisWeek);
  return {
    current,
    best,
    unit: "weeks",
    missedLast,
    scheduledToday: true,
    pausedToday: isPaused(today, pauses),
    week: { done, target },
  };
}

// One state per day for the calendar on the Habits screen, oldest first.
export function dayStates({ schedule, logs, pauses, startedOn, today }: StreakInput, days: number): { date: string; state: DayState }[] {
  const weekly = typeof schedule === "object" && "perWeek" in schedule;
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(today, i - days + 1);
    const log = logs.get(date);
    let state: DayState;
    if (log) state = log;
    else if (date < startedOn) state = "before";
    else if (isPaused(date, pauses)) state = "paused";
    else if (!isScheduled(schedule, date)) state = "off";
    else if (date === today || weekly) state = "open";
    else state = "missed";
    return { date, state };
  });
}
