import { WEEKDAYS, type Weekday } from "./plan/weekdays";

// Dates are plain "YYYY-MM-DD" strings in the user's own calendar. Arithmetic
// goes through UTC so it never shifts with the server's timezone.

const toUtc = (d: string) => new Date(`${d}T00:00:00Z`);
const fromUtc = (d: Date) => d.toISOString().slice(0, 10);

export const addDays = (d: string, n: number) => {
  const x = toUtc(d);
  x.setUTCDate(x.getUTCDate() + n);
  return fromUtc(x);
};

export const daysBetween = (from: string, to: string) => Math.round((toUtc(to).getTime() - toUtc(from).getTime()) / 86_400_000);

// Monday = mon … Sunday = sun
export const weekdayOf = (d: string): Weekday => WEEKDAYS[(toUtc(d).getUTCDay() + 6) % 7];

export const weekStart = (d: string) => addDays(d, -WEEKDAYS.indexOf(weekdayOf(d)));

// The user's calendar date for an instant. Before `dayStartHour` it still counts
// as the previous day, so a 12:30am tick lands on the evening before.
export function localDate(instant: Date, timeZone: string, dayStartHour = 0) {
  const shifted = new Date(instant.getTime() - dayStartHour * 3_600_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(shifted);
}

export const formatDay = (d: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }) =>
  new Intl.DateTimeFormat("en-IN", { ...opts, timeZone: "UTC" }).format(toUtc(d));
