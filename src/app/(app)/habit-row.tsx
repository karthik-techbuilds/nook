"use client";

import { useOptimistic, useTransition } from "react";
import { Check, Flame, Minus, Plus } from "lucide-react";
import { setCheck, setCount } from "./checkin-actions";
import type { HabitView } from "@/lib/checkins";
import { weekdayOf } from "@/lib/dates";
import { formatTime } from "@/lib/plan/describe";

type Log = HabitView["log"];

export function HabitRow({ habit: h, date, isToday }: { habit: HabitView; date: string; isToday: boolean }) {
  const [pending, startTransition] = useTransition();
  const [log, setLog] = useOptimistic<Log, Log>(h.log, (_, next) => next);
  const count = h.measure.type === "count" ? h.measure : null;
  const doneByOther = !log && h.doneBy;

  const update = (next: Log, run: () => Promise<void>) =>
    startTransition(async () => {
      setLog(next);
      await run();
    });

  const tap = () => {
    if (count) {
      const v = (log?.value ?? 0) >= count.target ? 0 : count.target;
      return update(v ? { status: "done", value: v } : null, () => setCount(h.id, date, v));
    }
    const next = log?.status === "done" ? null : "done";
    update(next ? { status: next, value: null } : null, () => setCheck(h.id, date, next));
  };

  const scaleDown = () => {
    const next = log?.status === "scaled" ? null : "scaled";
    update(next ? { status: next, value: null } : null, () => setCheck(h.id, date, next));
  };

  const step = (delta: number) => {
    const v = Math.max(0, (log?.value ?? 0) + delta);
    const status = v >= (count?.target ?? 1) ? "done" : "scaled";
    update(v ? { status, value: v } : null, () => setCount(h.id, date, v));
  };

  // Streak shown includes today's optimistic tick so the number moves as you tap.
  const streak = h.streak.current + (isToday && !h.log && log && h.streak.unit === "days" ? 1 : 0) - (isToday && h.log && !log && h.streak.unit === "days" ? 1 : 0);
  const weekDone = h.streak.week ? h.streak.week.done + (log && !h.log ? 1 : 0) - (!log && h.log ? 1 : 0) : 0;

  const meta = [
    formatTime(h.time),
    h.streak.week && `${weekDone} of ${h.streak.week.target} this week`,
    h.space && h.space.name,
  ].filter(Boolean);

  const circle =
    log?.status === "done" || doneByOther
      ? "border-accent bg-accent text-on-accent"
      : log?.status === "scaled"
        ? "border-accent bg-accent-soft text-accent"
        : "border-border text-transparent";

  return (
    <li className={`flex items-center gap-3 py-2.5 ${pending ? "opacity-80" : ""}`}>
      <button
        type="button"
        onClick={tap}
        aria-pressed={Boolean(log)}
        aria-label={`${h.name}: ${log ? (log.status === "done" ? "done" : "minimum done") : "not done"}`}
        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${circle}`}
      >
        <Check size={22} strokeWidth={2.75} aria-hidden />
      </button>

      <div className="flex min-w-0 flex-1 flex-col">
        <span className="font-medium leading-snug">{h.name}</span>
        {h.dayNotes[weekdayOf(date)] && <span className="text-sm leading-snug">{h.dayNotes[weekdayOf(date)]}</span>}
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-muted">
          {meta.length > 0 && <span>{meta.join(" · ")}</span>}
          {streak > 0 && (
            <span className="inline-flex items-center gap-0.5 text-accent">
              <Flame size={14} aria-hidden />
              {streak}
              {h.streak.unit === "weeks" ? "w" : ""}
            </span>
          )}
          {log?.status === "scaled" && !count && <span className="text-accent">minimum · still counts</span>}
          {doneByOther && <span>done by {h.doneBy}</span>}
          {isToday && h.streak.missedLast && !log && !doneByOther && (
            <span className="rounded-full bg-notice-soft px-2 text-xs text-notice">don&apos;t miss twice</span>
          )}
        </span>
      </div>

      {count ? (
        <div className="flex shrink-0 items-center">
          <button type="button" onClick={() => step(-1)} aria-label="One less" className="flex h-11 w-9 items-center justify-center text-muted">
            <Minus size={18} aria-hidden />
          </button>
          <span className="min-w-12 text-center text-sm tabular-nums">
            {log?.value ?? 0}/{count.target}
            {count.unit && <span className="block text-xs text-muted">{count.unit}</span>}
          </span>
          <button type="button" onClick={() => step(1)} aria-label="One more" className="flex h-11 w-9 items-center justify-center text-accent">
            <Plus size={18} aria-hidden />
          </button>
        </div>
      ) : (
        h.minimum &&
        log?.status !== "done" && (
          <button
            type="button"
            onClick={scaleDown}
            title={`Minimum: ${h.minimum}`}
            className={`h-11 shrink-0 rounded-xl border px-3 text-sm ${
              log?.status === "scaled" ? "border-accent bg-accent-soft text-accent" : "border-border text-muted"
            }`}
          >
            Minimum
          </button>
        )
      )}
    </li>
  );
}
