import { WEEKDAYS, type Weekday } from "./weekdays";

const DAY_NAMES: Record<Weekday, string> = {
  mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun",
};
export const DAY_LONG: Record<Weekday, string> = {
  mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday",
};

export function describeSchedule(schedule: unknown): string {
  if (schedule === "daily") return "Every day";
  if (schedule && typeof schedule === "object") {
    const s = schedule as { days?: Weekday[]; perWeek?: number };
    if (s.days) {
      const days = WEEKDAYS.filter((d) => s.days!.includes(d));
      if (days.length === 5 && !days.includes("sat") && !days.includes("sun")) return "Weekdays";
      return days.map((d) => DAY_NAMES[d]).join(", ");
    }
    if (s.perWeek) return `${s.perWeek}× a week`;
  }
  return "Every day";
}

export function describeMeasure(measure: unknown): string | null {
  const m = measure as { type?: string; target?: number; unit?: string } | null;
  return m?.type === "count" ? `Target ${m.target}${m.unit ? ` ${m.unit}` : ""}` : null;
}

// "07:45:00" → "7:45am"
export function formatTime(t: string | null): string | null {
  if (!t) return null;
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")}${h < 12 ? "am" : "pm"}`;
}

export function todayWeekday(timeZone: string): Weekday {
  const name = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone }).format(new Date()).toLowerCase();
  return name.slice(0, 3) as Weekday;
}
