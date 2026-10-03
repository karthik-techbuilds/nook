"use client";

import { useActionState, useState } from "react";
import { CalendarPlus, Plus } from "lucide-react";
import { addTodo, type TodoState } from "./actions";
import { ui } from "@/components/ui";

type Where = { id: string; label: string };

// One line to add a to-do; date and space are optional extras.
export function TodoAdd({ destinations, goal, today }: { destinations: Where[]; goal?: { key: string; where: string }; today: string }) {
  const [state, action, pending] = useActionState<TodoState, FormData>(addTodo, {});
  const [showDate, setShowDate] = useState(false);

  return (
    // A fresh form after each add clears the fields.
    <form key={state.added ?? 0} action={action} className="flex flex-col gap-2">
      <div className="flex gap-2">
        <input name="title" placeholder={goal ? "Next step for this goal" : "Add a to-do"} aria-label="New to-do" className={ui.input} required maxLength={200} />
        {!showDate && (
          <button type="button" onClick={() => setShowDate(true)} aria-label="Add a due date" className={`${ui.buttonQuiet} shrink-0 px-3 text-muted`}>
            <CalendarPlus size={18} aria-hidden />
          </button>
        )}
        <button aria-label="Add" disabled={pending} className={`${ui.buttonTone} shrink-0 px-3 ${goal ? "bg-goals" : "bg-todos"}`}>
          <Plus size={20} aria-hidden />
        </button>
      </div>
      {(showDate || (!goal && destinations.length > 1)) && (
        <div className="flex gap-2">
          {showDate && <input type="date" name="due" defaultValue={today} aria-label="Due date" className={`${ui.input} flex-1`} />}
          {!goal && destinations.length > 1 && (
            <select name="where" aria-label="Who it's for" className={`${ui.input} flex-1`} defaultValue="me">
              {destinations.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
          )}
        </div>
      )}
      {goal && (
        <>
          <input type="hidden" name="goal" value={goal.key} />
          <input type="hidden" name="where" value={goal.where} />
        </>
      )}
      {state.error && <p className={ui.notice}>{state.error}</p>}
    </form>
  );
}
