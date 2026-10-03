import type { Metadata } from "next";
import { Target } from "lucide-react";
import { deleteGoal, setGoalDone } from "./actions";
import { GoalForm } from "./goal-form";
import { HabitChips, goalTiming, whereOf } from "./goal-bits";
import { TodoAdd } from "../todos/todo-add";
import { TodoRow } from "../todos/todo-row";
import { Markdown } from "@/components/markdown";
import { ui } from "@/components/ui";
import { loadHabits, loadProfile, todayFor } from "@/lib/checkins";
import { loadDestinations } from "@/lib/plan/server";
import { requireUser } from "@/lib/session";
import { loadGoals, loadTodos } from "@/lib/todos";

export const metadata: Metadata = { title: "Goals" };

export default async function GoalsPage() {
  const { supabase, userId } = await requireUser();
  const profile = await loadProfile(supabase, userId);
  const today = todayFor(profile);
  const [goals, habits, todos, destinations] = await Promise.all([
    loadGoals(supabase),
    loadHabits(supabase, userId, profile, today),
    loadTodos(supabase, today),
    loadDestinations(supabase),
  ]);

  const habitsByScope: Record<string, { key: string; name: string }[]> = {};
  for (const h of habits) (habitsByScope[whereOf(h.space)] ??= []).push({ key: h.key, name: h.name });
  const active = goals.filter((g) => !g.doneAt);
  const achieved = goals.filter((g) => g.doneAt);

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className={ui.h1}>Goals</h1>
        <p className={ui.muted}>What the habits are for. Link habits to see their streaks, and add the next steps as to-dos.</p>
      </div>

      <details className={ui.card} open={goals.length === 0}>
        <summary className="flex h-8 cursor-pointer list-none items-center gap-2.5 font-semibold">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-goals-soft text-goals">
            <Target size={18} aria-hidden />
          </span>
          New goal
        </summary>
        <div className="mt-4">
          <GoalForm destinations={destinations} habitsByScope={habitsByScope} />
        </div>
      </details>

      {active.map((g) => {
        const steps = todos.filter((t) => t.goalKey === g.key && whereOf(t.space) === whereOf(g.space));
        const timing = goalTiming(g, today);
        return (
          <article key={g.id} className={`${ui.card} flex flex-col gap-3 border-l-4 border-l-goals`}>
            <header className="flex flex-col gap-0.5">
              <h2 className={ui.h2}>{g.title}</h2>
              <p className={ui.muted}>{[timing, g.space?.name].filter(Boolean).join(" · ") || "No date set"}</p>
            </header>
            <HabitChips goal={g} habits={habits} />
            {g.notes && <Markdown className="text-sm">{g.notes}</Markdown>}

            <div className="flex flex-col gap-1">
              <h3 className="text-sm font-medium text-muted">Next steps</h3>
              {steps.length > 0 && (
                <ul className="flex flex-col divide-y divide-border">
                  {steps.map((t) => (
                    <TodoRow key={t.id} todo={t} today={today} inGoal />
                  ))}
                </ul>
              )}
              <TodoAdd destinations={destinations} today={today} goal={{ key: g.key, where: whereOf(g.space) }} />
            </div>

            <details>
              <summary className="flex h-11 cursor-pointer list-none items-center text-sm text-goals">Edit goal</summary>
              <div className="flex flex-col gap-3 pt-2">
                <GoalForm
                  goal={{ id: g.id, title: g.title, targetDate: g.targetDate, notes: g.notes, habitKeys: g.habitKeys, where: whereOf(g.space) }}
                  destinations={destinations}
                  habitsByScope={habitsByScope}
                />
                <div className="flex gap-2">
                  <form action={setGoalDone.bind(null, g.id, true)} className="flex-1">
                    <button className={`${ui.buttonQuiet} w-full`}>Mark achieved</button>
                  </form>
                  <form action={deleteGoal.bind(null, g.id)}>
                    <button className={`${ui.buttonQuiet} text-muted`}>Delete</button>
                  </form>
                </div>
              </div>
            </details>
          </article>
        );
      })}

      {achieved.length > 0 && (
        <details>
          <summary className="flex h-11 cursor-pointer list-none items-center px-1 text-sm font-medium text-muted">
            Achieved · {achieved.length}
          </summary>
          <ul className={`${ui.card} flex flex-col divide-y divide-border py-1`}>
            {achieved.map((g) => (
              <li key={g.id} className="flex items-center justify-between gap-3 py-2">
                <span className="flex flex-col">
                  <span className="font-medium">{g.title}</span>
                  <span className={ui.muted}>{goalTiming(g, today)}</span>
                </span>
                <form action={setGoalDone.bind(null, g.id, false)}>
                  <button className="h-11 text-sm text-goals">Reopen</button>
                </form>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
