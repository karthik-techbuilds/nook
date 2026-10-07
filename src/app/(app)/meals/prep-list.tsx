"use client";

import { useEffect, useState, useTransition } from "react";
import { Check, RotateCcw, Timer } from "lucide-react";
import { resetList, setPrep } from "./actions";
import { PrepEdit } from "./row-edit";
import { useLiveRows } from "./use-live-rows";
import { ui } from "@/components/ui";
import { DAY_LONG } from "@/lib/plan/describe";

export type PrepTask = {
  id: string;
  title: string;
  minutes: number | null;
  day: string | null;
  notes: string | null;
  done_by: string | null;
  done_at: string | null;
};

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

// A countdown for one prep step. Lives on this device only.
function StepTimer({ minutes }: { minutes: number }) {
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!endsAt) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [endsAt]);

  const left = endsAt ? Math.max(0, Math.round((endsAt - now) / 1000)) : minutes * 60;
  const finished = endsAt !== null && left === 0;

  useEffect(() => {
    if (finished && "vibrate" in navigator) navigator.vibrate([200, 100, 200]);
  }, [finished]);

  return (
    <button
      type="button"
      onClick={() => {
        setNow(Date.now());
        setEndsAt(endsAt ? null : Date.now() + minutes * 60_000);
      }}
      className={`flex h-11 shrink-0 items-center gap-1 rounded-xl border px-2.5 text-sm tabular-nums ${
        finished ? "border-accent bg-accent text-on-accent" : endsAt ? "border-accent text-accent" : "border-border text-muted"
      }`}
      aria-label={endsAt ? "Stop timer" : `Start a ${minutes} minute timer`}
    >
      <Timer size={16} aria-hidden />
      {finished ? "Done" : mmss(left)}
    </button>
  );
}

export function PrepList({
  scopeId,
  tasks: initial,
  names,
  me,
  shared,
}: {
  scopeId: string;
  tasks: PrepTask[];
  names: Record<string, string>;
  me: string;
  shared: boolean;
}) {
  const [tasks, patch] = useLiveRows("prep_tasks", shared ? { column: "group_id", id: scopeId } : { column: "user_id", id: scopeId }, initial);
  const [, startTransition] = useTransition();
  const done = tasks.filter((t) => t.done_by).length;
  const minutesLeft = tasks.filter((t) => !t.done_by).reduce((s, t) => s + (t.minutes ?? 0), 0);

  const toggle = (t: PrepTask) => {
    const on = !t.done_by;
    patch(t.id, { done_by: on ? me : null, done_at: on ? new Date().toISOString() : null });
    startTransition(() => setPrep(t.id, on));
  };

  const reset = () => {
    if (!confirm("Untick all prep for a new week?")) return;
    for (const t of tasks) patch(t.id, { done_by: null, done_at: null });
    startTransition(() => resetList("prep_tasks", scopeId));
  };

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <p className={ui.muted}>
          {done === tasks.length ? "All prepped. Fridge is stocked." : `${done} of ${tasks.length} done`}
          {minutesLeft > 0 && ` · about ${minutesLeft} min left`}
        </p>
        <button type="button" onClick={reset} disabled={!done} className="flex h-11 items-center gap-1 text-sm text-muted disabled:opacity-50">
          <RotateCcw size={16} aria-hidden /> Start fresh
        </button>
      </div>

      <ol className={`${ui.card} flex flex-col divide-y divide-border py-1`}>
        {tasks.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center gap-x-3 py-2">
            <button
              type="button"
              onClick={() => toggle(t)}
              aria-pressed={Boolean(t.done_by)}
              aria-label={`${t.title}: ${t.done_by ? "done" : "not done"}`}
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 ${
                t.done_by ? "border-accent bg-accent text-on-accent" : "border-border text-transparent"
              }`}
            >
              <Check size={20} strokeWidth={2.75} aria-hidden />
            </button>
            <div className={`flex min-w-0 flex-1 flex-col ${t.done_by ? "text-muted" : ""}`}>
              <span className={t.done_by ? "line-through" : "font-medium"}>{t.title}</span>
              <span className="text-sm text-muted">
                {[
                  t.minutes && `${t.minutes} min`,
                  t.day && DAY_LONG[t.day as keyof typeof DAY_LONG],
                  shared && t.done_by && `done by ${t.done_by === me ? "you" : names[t.done_by] ?? "someone"}`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
              {t.notes && <span className="text-sm text-muted">{t.notes}</span>}
            </div>
            {t.minutes && !t.done_by ? <StepTimer minutes={t.minutes} /> : null}
            <PrepEdit task={t} />
          </li>
        ))}
      </ol>
    </section>
  );
}
