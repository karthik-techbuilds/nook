import { describe, expect, it } from "vitest";
import { addDays, localDate, weekStart, weekdayOf } from "./dates";
import { computeStreak, dayStates, type LogStatus, type StreakInput } from "./streaks";

// 2026-10-08 is a Thursday.
const TODAY = "2026-10-08";
const logs = (...days: (string | [string, LogStatus])[]) =>
  new Map(days.map((d) => (Array.isArray(d) ? d : [d, "done" as LogStatus])));
const input = (over: Partial<StreakInput>): StreakInput => ({
  schedule: "daily",
  logs: new Map(),
  pauses: [],
  startedOn: "2026-09-01",
  today: TODAY,
  ...over,
});

describe("dates", () => {
  it("knows weekdays and week starts", () => {
    expect(weekdayOf(TODAY)).toBe("thu");
    expect(weekStart(TODAY)).toBe("2026-10-05");
    expect(addDays("2026-10-31", 1)).toBe("2026-11-01");
  });

  it("counts ticks before the day-start hour for the evening before", () => {
    const halfPastMidnightIST = new Date("2026-10-08T19:00:00Z"); // 00:30 on 9 Oct in Kolkata
    expect(localDate(halfPastMidnightIST, "Asia/Kolkata", 4)).toBe("2026-10-08");
    expect(localDate(halfPastMidnightIST, "Asia/Kolkata", 0)).toBe("2026-10-09");
  });
});

describe("daily habits", () => {
  it("counts consecutive days, including today once ticked", () => {
    const r = computeStreak(input({ logs: logs("2026-10-06", "2026-10-07", TODAY) }));
    expect(r).toMatchObject({ current: 3, best: 3, missedLast: false });
  });

  it("doesn't break the streak just because today isn't done yet", () => {
    const r = computeStreak(input({ logs: logs("2026-10-06", "2026-10-07") }));
    expect(r.current).toBe(2);
  });

  it("breaks on a missed day and flags don't-miss-twice", () => {
    const r = computeStreak(input({ logs: logs("2026-10-04", "2026-10-05", "2026-10-06") }));
    expect(r).toMatchObject({ current: 0, best: 3, missedLast: true });
  });

  it("scaled days keep the streak", () => {
    const r = computeStreak(input({ logs: logs(["2026-10-06", "scaled"], ["2026-10-07", "scaled"]) }));
    expect(r.current).toBe(2);
  });

  it("skips paused days instead of missing them", () => {
    const r = computeStreak(
      input({
        logs: logs("2026-10-01", "2026-10-02", "2026-10-07"),
        pauses: [{ startsOn: "2026-10-03", endsOn: "2026-10-06" }],
      }),
    );
    expect(r).toMatchObject({ current: 3, missedLast: false });
  });

  it("knows when today is paused", () => {
    const r = computeStreak(input({ pauses: [{ startsOn: TODAY, endsOn: "2026-10-10" }] }));
    expect(r.pausedToday).toBe(true);
  });

  it("never counts days before the habit started as misses", () => {
    const r = computeStreak(input({ startedOn: "2026-10-07", logs: logs("2026-10-07") }));
    expect(r).toMatchObject({ current: 1, missedLast: false });
    expect(computeStreak(input({ startedOn: TODAY })).missedLast).toBe(false);
  });
});

describe("habits on fixed days", () => {
  const gym = { days: ["mon", "wed", "fri"] as ("mon" | "wed" | "fri")[] };

  it("ignores unscheduled days", () => {
    // Fri 2, Mon 5, Wed 7 done; Thu (today) isn't a gym day.
    const r = computeStreak(input({ schedule: gym, logs: logs("2026-10-02", "2026-10-05", "2026-10-07") }));
    expect(r).toMatchObject({ current: 3, scheduledToday: false, missedLast: false });
  });

  it("flags a missed gym day even with rest days after it", () => {
    const r = computeStreak(input({ schedule: gym, logs: logs("2026-10-02", "2026-10-05") }));
    expect(r).toMatchObject({ current: 0, best: 2, missedLast: true });
  });
});

describe("N times a week", () => {
  const thrice = { perWeek: 3 };

  it("counts weeks where the target was met, with this week still in progress", () => {
    const r = computeStreak(
      input({
        schedule: thrice,
        startedOn: "2026-09-21",
        logs: logs("2026-09-21", "2026-09-23", "2026-09-25", "2026-09-28", "2026-09-30", "2026-10-02", "2026-10-06"),
      }),
    );
    expect(r).toMatchObject({ current: 2, best: 2, unit: "weeks", missedLast: false, week: { done: 1, target: 3 } });
  });

  it("includes this week once it's met", () => {
    const r = computeStreak(input({ schedule: thrice, startedOn: "2026-10-05", logs: logs("2026-10-05", "2026-10-06", TODAY) }));
    expect(r.current).toBe(1);
  });

  it("flags last week when it fell short", () => {
    const r = computeStreak(input({ schedule: thrice, startedOn: "2026-09-28", logs: logs("2026-09-28") }));
    expect(r).toMatchObject({ current: 0, missedLast: true });
  });

  it("lowers a week's target when most of it was paused", () => {
    const r = computeStreak(
      input({
        schedule: thrice,
        startedOn: "2026-09-28",
        logs: logs("2026-09-28"),
        pauses: [{ startsOn: "2026-09-29", endsOn: "2026-10-04" }],
      }),
    );
    expect(r).toMatchObject({ current: 1, missedLast: false });
  });
});

describe("dayStates", () => {
  it("labels each day for the calendar", () => {
    // Fri 2 … Thu 8 Oct, started Sat 3, scheduled Mon/Wed/Thu.
    const states = dayStates(
      input({
        schedule: { days: ["mon", "wed", "thu"] },
        startedOn: "2026-10-03",
        logs: logs("2026-10-05", ["2026-10-07", "scaled"]),
      }),
      7,
    );
    expect(states.map((s) => s.state)).toEqual(["before", "off", "off", "done", "off", "scaled", "open"]);
  });

  it("marks past scheduled days without a tick as missed, and paused days as paused", () => {
    const states = dayStates(
      input({ startedOn: "2026-10-05", logs: logs("2026-10-07"), pauses: [{ startsOn: "2026-10-05", endsOn: "2026-10-05" }] }),
      4,
    );
    expect(states.map((s) => s.state)).toEqual(["paused", "missed", "done", "open"]);
  });
});
