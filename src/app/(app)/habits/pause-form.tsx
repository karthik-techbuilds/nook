"use client";

import { useActionState, useState } from "react";
import { addPause, type PauseState } from "../checkin-actions";
import { ui } from "@/components/ui";

// Collapsed to a button until needed. habitId undefined = pause every habit.
export function PauseForm({ habitId, today, label }: { habitId?: string; today: string; label: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<PauseState, FormData>(async (prev, fd) => {
    const result = await addPause(prev, fd);
    if (!result.error) setOpen(false);
    return result;
  }, {});

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={`${ui.buttonQuiet} w-full`}>
        {label}
      </button>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-3">
      {habitId && <input type="hidden" name="habitId" value={habitId} />}
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1">
          <span className={ui.label}>From</span>
          <input type="date" name="startsOn" defaultValue={today} className={ui.input} required />
        </label>
        <label className="flex flex-col gap-1">
          <span className={ui.label}>Until</span>
          <input type="date" name="endsOn" defaultValue={today} min={today} className={ui.input} required />
        </label>
      </div>
      <input name="reason" placeholder="Reason (optional), e.g. travelling" maxLength={80} className={ui.input} />
      <p className={ui.muted}>Paused days are skipped, so streaks carry on afterwards.</p>
      {state.error && <p className={ui.notice}>{state.error}</p>}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => setOpen(false)} className={ui.buttonQuiet}>
          Cancel
        </button>
        <button className={ui.button} disabled={pending}>
          Pause
        </button>
      </div>
    </form>
  );
}
