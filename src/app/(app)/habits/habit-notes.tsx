"use client";

import { useActionState, useState } from "react";
import { Pencil } from "lucide-react";
import { saveHabitNotes, type NotesState } from "../checkin-actions";
import { Markdown } from "@/components/markdown";
import { ui } from "@/components/ui";

// Notes on a habit: form cues, the weekly split, why it matters. Editable here;
// a later plan import keeps them unless the plan sets its own.
export function HabitNotes({ habitId, notes }: { habitId: string; notes: string | null }) {
  const [editing, setEditing] = useState(false);
  const [state, action, pending] = useActionState<NotesState, FormData>(async (prev, form) => {
    const next = await saveHabitNotes(habitId, prev, form);
    if (next.saved) setEditing(false);
    return next;
  }, {});

  if (!editing) {
    return (
      <div className="flex flex-col gap-1">
        {notes ? <Markdown className="text-sm text-muted">{notes}</Markdown> : null}
        <button type="button" onClick={() => setEditing(true)} className="inline-flex h-11 items-center gap-1.5 self-start text-sm text-habits">
          <Pencil size={14} aria-hidden />
          {notes ? "Edit notes" : "Add notes"}
        </button>
      </div>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-2">
      <textarea
        name="notes"
        defaultValue={notes ?? ""}
        rows={5}
        autoFocus
        placeholder="Form cues, the weekly split, what to do on a low day… (Markdown)"
        aria-label="Habit notes"
        className={`${ui.input} h-auto py-2 text-sm`}
      />
      {state.error && <p className={ui.notice}>{state.error}</p>}
      <div className="flex gap-2">
        <button className={`${ui.button} flex-1`} disabled={pending}>
          Save notes
        </button>
        <button type="button" onClick={() => setEditing(false)} className={ui.buttonQuiet}>
          Cancel
        </button>
      </div>
    </form>
  );
}
