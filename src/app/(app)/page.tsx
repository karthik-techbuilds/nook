import Link from "next/link";
import { CookingPot, Flame, HeartPulse, ListChecks, Target } from "lucide-react";
import { DayLogFields } from "./day-log-card";
import { HabitChips, goalTiming } from "./goals/goal-bits";
import { HabitRow } from "./habit-row";
import { TodoAdd } from "./todos/todo-add";
import { TodoRow } from "./todos/todo-row";
import { SectionCard } from "@/components/section-card";
import { ui } from "@/components/ui";
import { hasStarted, isDueOn, isPausedOn, isYours, loadHabits, loadProfile, todayFor } from "@/lib/checkins";
import { addDays, formatDay, weekdayOf } from "@/lib/dates";
import { loadDestinations } from "@/lib/plan/server";
import { requireUser } from "@/lib/session";
import { groupTodos, loadGoals, loadTodos } from "@/lib/todos";

const TODOS_SHOWN = 5;
const GOALS_SHOWN = 3;

// A planned total against its target, e.g. "1,420 / 1,850 kcal".
function Total({ label, value, target, unit }: { label: string; value: number; target?: number; unit: string }) {
  const n = (x: number) => Math.round(x).toLocaleString("en-IN");
  return (
    <div className="flex flex-1 flex-col gap-1">
      <span className="text-sm">
        <span className="font-medium tabular-nums">{n(value)}</span>
        <span className="text-muted">
          {target ? ` / ${n(target)}` : ""} {unit}
        </span>
      </span>
      {target ? (
        <div className="h-1.5 overflow-hidden rounded-full bg-border" role="img" aria-label={`${label}: ${n(value)} of ${n(target)} ${unit}`}>
          <div className="h-full rounded-full bg-meals" style={{ width: `${Math.min(100, (value / target) * 100)}%` }} />
        </div>
      ) : null}
    </div>
  );
}

export default async function TodayPage({ searchParams }: PageProps<"/">) {
  const { day } = await searchParams;
  const { supabase, userId } = await requireUser();
  const profile = await loadProfile(supabase, userId);
  const today = todayFor(profile);
  const viewingYesterday = day === "yesterday";
  const date = viewingYesterday ? addDays(today, -1) : today;

  const [habits, meals, plans, dayLog, spaces, todos, goals, destinations] = await Promise.all([
    loadHabits(supabase, userId, profile, date),
    supabase
      .from("meal_slots")
      .select("id, slot, title, for_users, kcal, protein_g, sort, scope_id")
      .eq("weekday", weekdayOf(date))
      .order("sort"),
    supabase.from("plans").select("scope_id, meal_slots, targets"),
    supabase.from("day_logs").select("energy, sleep_hours").eq("user_id", userId).eq("date", date).maybeSingle(),
    supabase.from("group_members").select("group_id", { count: "exact", head: true }).eq("user_id", userId),
    loadTodos(supabase, today),
    loadGoals(supabase),
    loadDestinations(supabase),
  ]);

  // Habits
  const mine = habits.filter(isYours);
  const live = mine.filter((h) => hasStarted(h, date));
  const upcoming = mine.filter((h) => !hasStarted(h, date));
  const paused = live.filter((h) => isPausedOn(h, date));
  const due = live.filter((h) => !isPausedOn(h, date) && isDueOn(h, date));
  const restDay = live.filter((h) => !isPausedOn(h, date) && !isDueOn(h, date));
  const protectedHabits = due.filter((h) => h.protected);
  const others = due.filter((h) => !h.protected);
  const checked = due.filter((h) => h.log || h.doneBy).length;
  const firstStart = upcoming.map((h) => h.startsOn!).sort()[0];

  // Meals, in each plan's slot order. Targets come from your own plan first.
  const planOf = new Map((plans.data ?? []).map((p) => [p.scope_id, p]));
  const slotIndex = (scopeId: string, slot: string) => {
    const i = ((planOf.get(scopeId)?.meal_slots ?? []) as string[]).indexOf(slot);
    return i < 0 ? 99 : i;
  };
  const myMeals = (meals.data ?? [])
    .filter((m) => !m.for_users || m.for_users.includes(userId))
    .sort((a, b) => slotIndex(a.scope_id, a.slot) - slotIndex(b.scope_id, b.slot) || a.sort - b.sort);
  const targets = ((planOf.get(userId)?.targets as { kcal?: number; proteinG?: number } | undefined) ??
    (plans.data ?? []).map((p) => p.targets as { kcal?: number; proteinG?: number }).find((t) => t?.kcal)) ?? {};
  const kcal = myMeals.reduce((s, m) => s + Number(m.kcal ?? 0), 0);
  const protein = myMeals.reduce((s, m) => s + Number(m.protein_g ?? 0), 0);
  const hasNutrition = myMeals.some((m) => m.kcal !== null || m.protein_g !== null);

  // To-dos and goals
  const t = groupTodos(todos, today);
  const urgent = [...t.overdue, ...t.today];
  const shownTodos = [...urgent, ...t.anytime].slice(0, TODOS_SHOWN);
  const openTodos = todos.length - t.done.length;
  const activeGoals = goals.filter((g) => !g.doneAt);

  const tab = (active: boolean) =>
    `flex h-9 items-center rounded-lg px-3 text-sm ${active ? "bg-surface font-medium shadow-sm" : "text-muted"}`;

  return (
    <>
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className={ui.muted}>{formatDay(date, { weekday: "long", day: "numeric", month: "long" })}</p>
          <h1 className={ui.h1}>{viewingYesterday ? "Yesterday" : `Hi ${profile.displayName ?? "there"}`}</h1>
        </div>
        <nav className="flex rounded-xl border border-border bg-background p-0.5" aria-label="Day">
          <Link href="/?day=yesterday" className={tab(viewingYesterday)} aria-current={viewingYesterday ? "page" : undefined}>
            Yesterday
          </Link>
          <Link href="/" className={tab(!viewingYesterday)} aria-current={!viewingYesterday ? "page" : undefined}>
            Today
          </Link>
        </nav>
      </div>

      <SectionCard
        tone="habits"
        icon={Flame}
        title="Habits"
        aside={due.length > 0 && (checked === due.length ? "All done" : `${checked} of ${due.length}`)}
        href="/habits"
      >
        {mine.length === 0 ? (
          <>
            <p className={ui.muted}>Import your plan and your habits appear here, ready to tick off.</p>
            <Link href="/import" className={ui.button}>
              Import a plan
            </Link>
          </>
        ) : (
          <>
            {due.length > 0 && (
              <div className="h-1.5 overflow-hidden rounded-full bg-border" aria-hidden>
                <div className="h-full rounded-full bg-habits transition-all" style={{ width: `${(checked / due.length) * 100}%` }} />
              </div>
            )}
            {viewingYesterday && due.length > 0 && <p className={ui.muted}>Editable until today ends.</p>}

            {protectedHabits.length > 0 && (
              <ul className="-mx-4 flex flex-col divide-y divide-border border-b border-border bg-habits-soft/40 px-4">
                {protectedHabits.map((h) => (
                  <HabitRow key={h.id} habit={h} date={date} isToday={!viewingYesterday} />
                ))}
              </ul>
            )}
            {others.length > 0 && (
              <ul className="-my-1 flex flex-col divide-y divide-border">
                {others.map((h) => (
                  <HabitRow key={h.id} habit={h} date={date} isToday={!viewingYesterday} />
                ))}
              </ul>
            )}

            {(restDay.length > 0 || paused.length > 0 || upcoming.length > 0) && (
              <p className={ui.muted}>
                {restDay.length > 0 && <>Not scheduled {viewingYesterday ? "yesterday" : "today"}: {restDay.map((h) => h.name).join(", ")}. </>}
                {upcoming.length > 0 && (
                  <>
                    {upcoming.length === mine.length ? `Your plan starts ${formatDay(firstStart)}` : "Starting later"}:{" "}
                    {upcoming.map((h) => h.name).join(", ")}.{" "}
                  </>
                )}
                {paused.length > 0 && (
                  <>
                    Paused: {paused.map((h) => h.name).join(", ")}.{" "}
                    <Link href="/habits" className="underline">
                      Manage
                    </Link>
                  </>
                )}
              </p>
            )}
          </>
        )}
      </SectionCard>

      {!viewingYesterday && (
        <SectionCard
          tone="todos"
          icon={ListChecks}
          title="To-dos"
          aside={t.overdue.length ? `${t.overdue.length} overdue` : openTodos ? `${openTodos} open` : undefined}
          href="/todos"
        >
          {shownTodos.length > 0 && (
            <ul className="-my-1 flex flex-col divide-y divide-border">
              {shownTodos.map((todo) => (
                <TodoRow key={todo.id} todo={todo} today={today} />
              ))}
            </ul>
          )}
          {openTodos > shownTodos.length && (
            <Link href="/todos" className="text-sm text-todos">
              {openTodos - shownTodos.length} more
              {t.later.length ? `, ${t.later.length} coming up` : ""}
            </Link>
          )}
          <TodoAdd destinations={destinations} today={today} />
        </SectionCard>
      )}

      {myMeals.length > 0 && (
        <SectionCard tone="meals" icon={CookingPot} title={viewingYesterday ? "Yesterday's meals" : "Meals"} href="/meals" linkLabel="Week">
          <ul className="flex flex-col gap-2">
            {myMeals.map((m) => (
              <li key={m.id} className="flex items-baseline gap-3">
                <span className="w-20 shrink-0 text-xs uppercase tracking-wide text-meals">{m.slot}</span>
                <span className="flex-1">{m.title}</span>
                {(m.kcal !== null || m.protein_g !== null) && (
                  <span className="shrink-0 text-xs tabular-nums text-muted">
                    {[m.kcal !== null && `${Math.round(m.kcal)} kcal`, m.protein_g !== null && `${Math.round(m.protein_g)} g`].filter(Boolean).join(" · ")}
                  </span>
                )}
              </li>
            ))}
          </ul>
          {hasNutrition && (
            <div className="flex gap-4 border-t border-border pt-3">
              <Total label="Planned calories" value={kcal} target={targets.kcal} unit="kcal" />
              <Total label="Planned protein" value={protein} target={targets.proteinG} unit="g protein" />
            </div>
          )}
        </SectionCard>
      )}

      {!viewingYesterday && (
        <SectionCard tone="goals" icon={Target} title="Goals" aside={activeGoals.length > GOALS_SHOWN ? `${activeGoals.length} active` : undefined} href="/goals">
          {activeGoals.length === 0 ? (
            <p className={ui.muted}>
              What are the habits for?{" "}
              <Link href="/goals" className="text-goals underline">
                Set a goal
              </Link>{" "}
              and link the habits that get you there.
            </p>
          ) : (
            <ul className="flex flex-col gap-3">
              {activeGoals.slice(0, GOALS_SHOWN).map((g) => (
                <li key={g.id} className="flex flex-col gap-1.5 border-l-2 border-goals pl-3">
                  <span className="flex flex-col">
                    <span className="font-medium leading-snug">{g.title}</span>
                    {goalTiming(g, today) && <span className={ui.muted}>{goalTiming(g, today)}</span>}
                  </span>
                  <HabitChips goal={g} habits={habits} />
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      )}

      {mine.length > 0 && (
        <SectionCard tone="checkin" icon={HeartPulse} title="How you're doing">
          <DayLogFields key={date} date={date} initial={{ energy: dayLog.data?.energy ?? null, sleepHours: dayLog.data?.sleep_hours ?? null }} />
        </SectionCard>
      )}

      {!spaces.count && (
        <section className={`${ui.card} flex flex-col gap-3`}>
          <div className="flex flex-col gap-1">
            <h2 className={ui.h2}>Live with someone?</h2>
            <p className={ui.muted}>
              Create a space for your household to share meal plans, groceries and to-dos. Your own habits stay private.
            </p>
          </div>
          <Link href="/spaces" className={ui.buttonQuiet}>
            Set up a space
          </Link>
        </section>
      )}
    </>
  );
}
