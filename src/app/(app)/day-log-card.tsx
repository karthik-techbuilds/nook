"use client";

import { useOptimistic, useState, useTransition } from "react";
import { saveDayLog } from "./checkin-actions";
import { ui } from "@/components/ui";

type DayLog = { energy: number | null; sleepHours: number | null };

// Optional: energy (1–10) and last night's sleep. One tap each. Sits inside the check-in card on Today.
export function DayLogFields({ date, initial }: { date: string; initial: DayLog }) {
  const [, startTransition] = useTransition();
  const [log, setLog] = useOptimistic<DayLog, Partial<DayLog>>(initial, (cur, patch) => ({ ...cur, ...patch }));
  const [sleep, setSleep] = useState(initial.sleepHours?.toString() ?? "");

  const save = (patch: Partial<DayLog>) =>
    startTransition(async () => {
      setLog(patch);
      await saveDayLog(date, patch);
    });

  const saveSleep = () => {
    const hours = sleep.trim() === "" ? null : Math.round(Number(sleep) * 2) / 2;
    if (hours !== null && (Number.isNaN(hours) || hours < 0 || hours > 24)) return;
    if (hours !== initial.sleepHours) save({ sleepHours: hours });
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <span className={ui.label}>Energy</span>
        <div className="grid grid-cols-10 gap-1">
          {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => save({ energy: log.energy === n ? null : n })}
              aria-pressed={log.energy === n}
              className={`h-11 rounded-lg text-sm tabular-nums ${
                log.energy === n ? "bg-checkin font-medium text-surface" : "border border-border text-muted"
              }`}
            >
              {n}
            </button>
          ))}
        </div>
      </div>
      <label className="flex items-center justify-between gap-3">
        <span className={ui.label}>Sleep last night</span>
        <span className="flex items-center gap-2">
          <input
            inputMode="decimal"
            value={sleep}
            onChange={(e) => setSleep(e.target.value)}
            onBlur={saveSleep}
            onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
            placeholder="–"
            className={`${ui.input} w-20 text-center tabular-nums`}
          />
          <span className={ui.muted}>hours</span>
        </span>
      </label>
    </div>
  );
}
