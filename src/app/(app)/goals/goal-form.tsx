"use client";

import { useActionState, useState } from "react";
import { saveGoal, type GoalState } from "./actions";
import { ui } from "@/components/ui";

type Where = { id: string; label: string };
type HabitOption = { key: string; name: string };
type Initial = { id: string; title: string; targetDate: string | null; notes: string | null; habitKeys: string[]; where: string };

// Add or edit a goal. Linked habits come from the goal's own space (or your private habits).
export function GoalForm({
  goal,
  destinations,
  habitsByScope,
  onDone,
}: {
  goal?: Initial;
  destinations: Where[];
  habitsByScope: Record<string, HabitOption[]>;
  onDone?: () => void;
}) {
  const [state, action, pending] = useActionState<GoalState, FormData>(async (prev, form) => {
    const next = await saveGoal(goal?.id ?? null, prev, form);
    if (next.saved) onDone?.();
    return next;
  }, {});
  const [where, setWhere] = useState(goal?.where ?? "me");
  const habits = habitsByScope[where] ?? [];

  return (
    <form key={goal ? undefined : (state.saved ?? 0)} action={action} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1.5">
        <span className={ui.label}>Goal</span>
        <input name="title" defaultValue={goal?.title} placeholder="e.g. Lose 6 kg, run 5k" className={ui.input} required maxLength={120} />
      </label>
      <div className="flex gap-2">
        <label className="flex flex-1 flex-col gap-1.5">
          <span className={ui.label}>By</span>
          <input type="date" name="by" defaultValue={goal?.targetDate ?? ""} className={ui.input} />
        </label>
        {!goal && destinations.length > 1 && (
          <label className="flex flex-1 flex-col gap-1.5">
            <span className={ui.label}>For</span>
            <select name="where" value={where} onChange={(e) => setWhere(e.target.value)} className={ui.input}>
              {destinations.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <label className="flex flex-col gap-1.5">
        <span className={ui.label}>Notes</span>
        <textarea
          name="notes"
          defaultValue={goal?.notes ?? ""}
          rows={4}
          placeholder="Why it matters, how you'll know you're there, milestones…"
          className={`${ui.input} h-auto py-2`}
        />
        <span className={ui.muted}>Markdown works: **bold**, lists with -.</span>
      </label>
      {habits.length > 0 && (
        <fieldset className="flex flex-col gap-1.5">
          <legend className={`${ui.label} mb-1.5`}>Habits that move it forward</legend>
          <div className="flex flex-wrap gap-2">
            {habits.map((h) => (
              <label key={h.key} className="cursor-pointer">
                <input type="checkbox" name="habits" value={h.key} defaultChecked={goal?.habitKeys.includes(h.key)} className="peer sr-only" />
                <span className="flex h-11 items-center rounded-full border border-border px-3 text-sm text-muted peer-checked:border-goals peer-checked:bg-goals-soft peer-checked:text-goals peer-focus-visible:ring-2 peer-focus-visible:ring-goals">
                  {h.name}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {state.error && <p className={ui.notice}>{state.error}</p>}
      <button className={`${ui.buttonTone} bg-goals`} disabled={pending}>
        {goal ? "Save goal" : "Add goal"}
      </button>
    </form>
  );
}
