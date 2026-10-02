import type { Metadata } from "next";
import Link from "next/link";
import { ui } from "@/components/ui";
import { describeMeasure, describeSchedule, formatTime } from "@/lib/plan/describe";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Habits" };

export default async function HabitsPage() {
  const { supabase, userId } = await requireUser();
  // RLS returns your own habits plus those of spaces you're in.
  const { data: habits } = await supabase
    .from("habits")
    .select("id, key, name, schedule, time_of_day, minimum, protected, completion, measure, notes, group_id, groups(name), habit_participants(user_id)")
    .is("archived_at", null)
    .order("protected", { ascending: false })
    .order("sort");

  if (!habits?.length) {
    return (
      <>
        <h1 className={ui.h1}>Habits</h1>
        <section className={`${ui.card} flex flex-col gap-3`}>
          <div className="flex flex-col gap-1">
            <h2 className={ui.h2}>No habits yet</h2>
            <p className={ui.muted}>Import a plan to add your habits. Streaks and check-ins come next.</p>
          </div>
          <Link href="/import" className={ui.button}>
            Import a plan
          </Link>
        </section>
      </>
    );
  }

  // Your own first, then each space.
  const groups = new Map<string, { title: string; items: typeof habits }>();
  for (const h of habits) {
    const space = Array.isArray(h.groups) ? h.groups[0] : h.groups;
    const id = h.group_id ?? "me";
    if (!groups.has(id)) groups.set(id, { title: h.group_id ? `${space?.name} (shared)` : "Mine (private)", items: [] });
    groups.get(id)!.items.push(h);
  }
  const sections = [...groups.entries()].sort(([a], [b]) => (a === "me" ? -1 : b === "me" ? 1 : 0));

  return (
    <>
      <h1 className={ui.h1}>Habits</h1>
      {sections.map(([id, { title, items }]) => (
        <section key={id} className="flex flex-col gap-2">
          <h2 className={`${ui.muted} font-medium`}>{title}</h2>
          <ul className={`${ui.card} flex flex-col divide-y divide-border p-0`}>
            {items.map((h) => {
              const tracking = h.habit_participants.some((p) => p.user_id === userId);
              const meta = [
                describeSchedule(h.schedule),
                formatTime(h.time_of_day),
                describeMeasure(h.measure),
                h.group_id && (h.completion === "any" ? "anyone's tick counts" : `${h.habit_participants.length} tracking`),
              ].filter(Boolean);
              return (
                <li key={h.id} className="px-4 py-3">
                  <details>
                    <summary className="flex cursor-pointer list-none flex-col gap-0.5">
                      <span className="flex items-center gap-2 font-medium">
                        {h.name}
                        {h.protected && <span className="rounded-full bg-accent-soft px-2 text-xs text-accent">protected</span>}
                        {h.group_id && h.completion === "each" && tracking && (
                          <span className="rounded-full bg-accent-soft px-2 text-xs text-accent">you&apos;re in</span>
                        )}
                      </span>
                      <span className={ui.muted}>{meta.join(" · ")}</span>
                    </summary>
                    <div className={`${ui.muted} mt-2 flex flex-col gap-1 whitespace-pre-wrap`}>
                      {h.minimum && <span>Minimum version: {h.minimum}</span>}
                      {h.notes && <span>{h.notes}</span>}
                      {!h.minimum && !h.notes && <span>No notes.</span>}
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </>
  );
}
