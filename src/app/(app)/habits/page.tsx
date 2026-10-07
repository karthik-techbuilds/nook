import type { Metadata } from "next";
import Link from "next/link";
import { Flame } from "lucide-react";
import { endPause, joinHabit, leaveHabit } from "../checkin-actions";
import { HabitAdd, HabitEdit } from "./habit-add";
import { HabitNotes } from "./habit-notes";
import { PauseForm } from "./pause-form";
import { ui } from "@/components/ui";
import { isYours, loadHabits, loadProfile, todayFor, type HabitView } from "@/lib/checkins";
import { addDays, daysBetween, formatDay, weekStart } from "@/lib/dates";
import { DAY_LONG, describeMeasure, describeSchedule, formatTime } from "@/lib/plan/describe";
import { WEEKDAYS } from "@/lib/plan/schema";
import { loadDestinations } from "@/lib/plan/server";
import { requireUser } from "@/lib/session";
import type { DayState } from "@/lib/streaks";

export const metadata: Metadata = { title: "Habits" };

const WEEKS = 8;
const CELL: Record<DayState, string> = {
  done: "bg-accent",
  scaled: "bg-accent/45",
  missed: "bg-border",
  open: "border border-border",
  paused: "bg-notice-soft",
  off: "",
  before: "",
};

function Calendar({ days }: { days: HabitView["calendar"] }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="grid grid-cols-7 gap-1" role="img" aria-label="Last 8 weeks">
        {days.map((d) => (
          <span key={d.date} title={`${formatDay(d.date)}: ${d.state}`} className={`aspect-square rounded ${CELL[d.state]}`} />
        ))}
      </div>
      <div className="flex flex-wrap gap-x-3 text-xs text-muted">
        <span><span className="mr-1 inline-block h-2 w-2 rounded-sm bg-accent" />done</span>
        <span><span className="mr-1 inline-block h-2 w-2 rounded-sm bg-accent/45" />minimum</span>
        <span><span className="mr-1 inline-block h-2 w-2 rounded-sm bg-border" />missed</span>
        <span><span className="mr-1 inline-block h-2 w-2 rounded-sm bg-notice-soft" />paused</span>
      </div>
    </div>
  );
}

export default async function HabitsPage() {
  const { supabase, userId } = await requireUser();
  const profile = await loadProfile(supabase, userId);
  const today = todayFor(profile);
  // Calendar rows run Monday to Sunday, so start on a Monday 7 weeks back.
  const calendarDays = daysBetween(addDays(weekStart(today), -7 * (WEEKS - 1)), today) + 1;
  const habits = await loadHabits(supabase, userId, profile, today, calendarDays);

  const destinations = await loadDestinations(supabase);

  const { data: allPauses } = await supabase
    .from("habit_pauses")
    .select("id, starts_on, ends_on, reason")
    .eq("user_id", userId)
    .is("habit_id", null)
    .gte("ends_on", today)
    .order("starts_on");

  if (!habits.length) {
    return (
      <>
        <h1 className={ui.h1}>Habits</h1>
        <section className={`${ui.card} flex flex-col gap-3`}>
          <div className="flex flex-col gap-1">
            <h2 className={ui.h2}>No habits yet</h2>
            <p className={ui.muted}>Add one yourself, or import a plan to bring in a whole set.</p>
          </div>
          <HabitAdd destinations={destinations} primary />
          <Link href="/import" className={ui.buttonQuiet}>
            Import a plan
          </Link>
        </section>
      </>
    );
  }

  const sections = new Map<string, { title: string; items: HabitView[] }>();
  for (const h of habits) {
    const id = h.space?.id ?? "me";
    if (!sections.has(id)) sections.set(id, { title: h.space ? `${h.space.name} (shared)` : "Mine (private)", items: [] });
    sections.get(id)!.items.push(h);
  }
  const ordered = [...sections.entries()].sort(([a], [b]) => (a === "me" ? -1 : b === "me" ? 1 : 0));

  return (
    <>
      <h1 className={ui.h1}>Habits</h1>

      <HabitAdd destinations={destinations} />

      <section className={`${ui.card} flex flex-col gap-3`}>
        <div className="flex flex-col gap-1">
          <h2 className={ui.h2}>Away or unwell?</h2>
          <p className={ui.muted}>Pause everything for a few days. Nothing counts as missed.</p>
        </div>
        {(allPauses ?? []).map((p) => (
          <div key={p.id} className="flex items-center justify-between gap-2 rounded-xl bg-notice-soft px-3 py-2 text-sm text-notice">
            <span>
              All paused {formatDay(p.starts_on)} – {formatDay(p.ends_on)}
              {p.reason ? ` · ${p.reason}` : ""}
            </span>
            <form action={endPause.bind(null, p.id)}>
              <button className="h-11 font-medium underline">{p.starts_on <= today ? "End now" : "Cancel"}</button>
            </form>
          </div>
        ))}
        <PauseForm today={today} label="Pause all habits" />
      </section>

      {ordered.map(([id, { title, items }]) => (
        <section key={id} className="flex flex-col gap-2">
          <h2 className={`${ui.muted} px-1 font-medium`}>{title}</h2>
          {items.map((h) => {
            const own = h.pauses.filter((p) => p.habitId === h.id && p.endsOn >= today);
            const joinable = h.space && h.completion === "each";
            const meta = [
              describeSchedule(h.schedule),
              formatTime(h.time),
              describeMeasure(h.measure),
              h.space && (h.completion === "any" ? "anyone's tick counts" : `${h.participants} taking part`),
            ].filter(Boolean);
            return (
              <details key={h.id} className={ui.card}>
                <summary className="flex cursor-pointer list-none items-start justify-between gap-3">
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="flex flex-wrap items-center gap-2 font-medium">
                      {h.name}
                      {h.protected && <span className="rounded-full bg-accent-soft px-2 text-xs text-accent">protected</span>}
                      {joinable && !h.tracking && <span className="rounded-full border border-border px-2 text-xs text-muted">not joined</span>}
                      {h.startsOn && h.startsOn > today && (
                        <span className="rounded-full border border-border px-2 text-xs text-muted">starts {formatDay(h.startsOn)}</span>
                      )}
                    </span>
                    <span className={ui.muted}>{meta.join(" · ")}</span>
                  </span>
                  {isYours(h) && (
                    <span className="flex shrink-0 flex-col items-end">
                      <span className="inline-flex items-center gap-1 font-semibold text-habits">
                        <Flame size={16} aria-hidden />
                        {h.streak.current}
                        <span className="text-sm font-normal">{h.streak.unit === "weeks" ? "wk" : "d"}</span>
                      </span>
                      <span className="text-xs text-muted">best {h.streak.best}</span>
                    </span>
                  )}
                </summary>

                <div className="mt-3 flex flex-col gap-3">
                  {isYours(h) && <Calendar days={h.calendar} />}
                  {h.minimum && <p className="text-sm">Minimum version: {h.minimum}</p>}
                  {Object.keys(h.dayNotes).length > 0 && (
                    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                      {WEEKDAYS.filter((d) => h.dayNotes[d]).map((d) => (
                        <div key={d} className="contents">
                          <dt className="text-muted">{DAY_LONG[d].slice(0, 3)}</dt>
                          <dd>{h.dayNotes[d]}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                  <HabitNotes habitId={h.id} notes={h.notes} />

                  {own.map((p) => (
                    <div key={p.id} className="flex items-center justify-between gap-2 rounded-xl bg-notice-soft px-3 py-2 text-sm text-notice">
                      <span>Paused {formatDay(p.startsOn)} – {formatDay(p.endsOn)}</span>
                      <form action={endPause.bind(null, p.id)}>
                        <button className="h-11 font-medium underline">{p.startsOn <= today ? "End now" : "Cancel"}</button>
                      </form>
                    </div>
                  ))}

                  {joinable && (
                    <form action={(h.tracking ? leaveHabit : joinHabit).bind(null, h.id)}>
                      <button className={`${h.tracking ? ui.buttonQuiet : ui.button} w-full`}>
                        {h.tracking ? "Stop tracking this" : "Join: track it with your own streak"}
                      </button>
                    </form>
                  )}
                  <HabitEdit habit={{ id: h.id, name: h.name, schedule: h.schedule, time: h.time, measure: h.measure, minimum: h.minimum }} />
                  {isYours(h) && <PauseForm habitId={h.id} today={today} label="Pause this habit" />}
                </div>
              </details>
            );
          })}
        </section>
      ))}
    </>
  );
}
