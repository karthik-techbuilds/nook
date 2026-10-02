import Link from "next/link";
import { DayLogCard } from "./day-log-card";
import { HabitRow } from "./habit-row";
import { ui } from "@/components/ui";
import { isDueOn, isPausedOn, isYours, loadHabits, loadProfile, todayFor } from "@/lib/checkins";
import { addDays, formatDay, weekdayOf } from "@/lib/dates";
import { requireUser } from "@/lib/session";

export default async function TodayPage({ searchParams }: PageProps<"/">) {
  const { day } = await searchParams;
  const { supabase, userId } = await requireUser();
  const profile = await loadProfile(supabase, userId);
  const today = todayFor(profile);
  const viewingYesterday = day === "yesterday";
  const date = viewingYesterday ? addDays(today, -1) : today;

  const [habits, meals, dayLog, spaces] = await Promise.all([
    loadHabits(supabase, userId, profile, date),
    supabase
      .from("meal_slots")
      .select("id, slot, title, for_users, notes, sort, scope_id, group_id, groups(name)")
      .eq("weekday", weekdayOf(date))
      .order("sort"),
    supabase.from("day_logs").select("energy, sleep_hours").eq("user_id", userId).eq("date", date).maybeSingle(),
    supabase.from("group_members").select("group_id", { count: "exact", head: true }).eq("user_id", userId),
  ]);

  const mine = habits.filter(isYours);
  const paused = mine.filter((h) => isPausedOn(h, date));
  const due = mine.filter((h) => !isPausedOn(h, date) && isDueOn(h, date));
  const restDay = mine.filter((h) => !isPausedOn(h, date) && !isDueOn(h, date));
  const protectedHabits = due.filter((h) => h.protected);
  const others = due.filter((h) => !h.protected);
  const checked = due.filter((h) => h.log || h.doneBy).length;
  const myMeals = (meals.data ?? []).filter((m) => !m.for_users || m.for_users.includes(userId));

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

      {mine.length === 0 ? (
        <section className={`${ui.card} flex flex-col gap-3`}>
          <div className="flex flex-col gap-1">
            <h2 className={ui.h2}>No habits yet</h2>
            <p className={ui.muted}>Import your plan and your habits appear here, ready to tick off.</p>
          </div>
          <Link href="/import" className={ui.button}>
            Import a plan
          </Link>
        </section>
      ) : (
        <>
          {due.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between">
                <span className={ui.muted}>
                  {checked === due.length ? "All done. Nice." : `${checked} of ${due.length} done`}
                </span>
                {viewingYesterday && <span className={ui.muted}>Editable until today ends</span>}
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-border" aria-hidden>
                <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${(checked / due.length) * 100}%` }} />
              </div>
            </div>
          )}

          {protectedHabits.length > 0 && (
            <ul className={`${ui.card} flex flex-col divide-y divide-border py-1`}>
              {protectedHabits.map((h) => (
                <HabitRow key={h.id} habit={h} date={date} isToday={!viewingYesterday} />
              ))}
            </ul>
          )}

          {others.length > 0 && (
            <ul className={`${ui.card} flex flex-col divide-y divide-border py-1`}>
              {others.map((h) => (
                <HabitRow key={h.id} habit={h} date={date} isToday={!viewingYesterday} />
              ))}
            </ul>
          )}

          {(restDay.length > 0 || paused.length > 0) && (
            <p className={`${ui.muted} px-1`}>
              {restDay.length > 0 && <>Not scheduled {viewingYesterday ? "yesterday" : "today"}: {restDay.map((h) => h.name).join(", ")}. </>}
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

      {myMeals.length > 0 && (
        <section className={`${ui.card} flex flex-col gap-2`}>
          <div className="flex items-baseline justify-between">
            <h2 className={ui.h2}>{viewingYesterday ? "Yesterday's" : "Today's"} meals</h2>
            <Link href="/meals" className="text-sm text-accent">
              Week
            </Link>
          </div>
          <ul className="flex flex-col gap-1.5">
            {myMeals.map((m) => (
              <li key={m.id} className="flex gap-3">
                <span className="w-20 shrink-0 text-xs uppercase leading-6 tracking-wide text-muted">{m.slot}</span>
                <span>{m.title}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {mine.length > 0 && (
        <DayLogCard
          key={date}
          date={date}
          initial={{ energy: dayLog.data?.energy ?? null, sleepHours: dayLog.data?.sleep_hours ?? null }}
        />
      )}

      {!spaces.count && (
        <section className={`${ui.card} flex flex-col gap-3`}>
          <div className="flex flex-col gap-1">
            <h2 className={ui.h2}>Live with someone?</h2>
            <p className={ui.muted}>
              Create a space for your household to share meal plans and groceries. Your own habits stay private.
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
