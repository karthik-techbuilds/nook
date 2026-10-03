import { Flame } from "lucide-react";
import type { HabitView } from "@/lib/checkins";
import { daysBetween, formatDay } from "@/lib/dates";
import type { Goal } from "@/lib/todos";

export const whereOf = (space: { id: string } | null) => space?.id ?? "me";

export function goalTiming(g: Pick<Goal, "targetDate" | "doneAt">, today: string) {
  if (g.doneAt) return `Achieved ${formatDay(g.doneAt.slice(0, 10))}`;
  if (!g.targetDate) return null;
  const left = daysBetween(today, g.targetDate);
  if (left < 0) return `Was due ${formatDay(g.targetDate)}`;
  if (left === 0) return "Due today";
  return `By ${formatDay(g.targetDate)} · ${left > 60 ? `${Math.round(left / 7)} weeks` : `${left} ${left === 1 ? "day" : "days"}`} left`;
}

// Linked habits with their current streak, the goal's colour when the streak is going.
export function HabitChips({ goal, habits }: { goal: Goal; habits: HabitView[] }) {
  const linked = goal.habitKeys
    .map((k) => habits.find((h) => h.key === k && whereOf(h.space) === whereOf(goal.space)))
    .filter((h): h is HabitView => Boolean(h));
  if (!linked.length) return null;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {linked.map((h) => (
        <li
          key={h.id}
          className={`inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-xs ${h.streak.current ? "bg-goals-soft text-goals" : "border border-border text-muted"}`}
        >
          {h.name}
          {h.streak.current > 0 && (
            <>
              <Flame size={12} aria-hidden />
              {h.streak.current}
              {h.streak.unit === "weeks" ? "w" : ""}
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

