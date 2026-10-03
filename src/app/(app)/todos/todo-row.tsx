"use client";

import { useActionState, useOptimistic, useState, useTransition } from "react";
import { Check, ChevronDown, Trash2 } from "lucide-react";
import { deleteTodo, setTodoDone, updateTodo, type TodoState } from "./actions";
import { Markdown } from "@/components/markdown";
import { ui } from "@/components/ui";
import { addDays, formatDay } from "@/lib/dates";
import type { Todo } from "@/lib/todos";

export function dueLabel(due: string, today: string) {
  if (due === today) return "Today";
  if (due === addDays(today, 1)) return "Tomorrow";
  if (due === addDays(today, -1)) return "Yesterday";
  return formatDay(due);
}

// Inside a goal's card, the goal and space are already shown (inGoal).
export function TodoRow({ todo: t, today, inGoal = false }: { todo: Todo; today: string; inGoal?: boolean }) {
  const [pending, startTransition] = useTransition();
  const [done, setDone] = useOptimistic(Boolean(t.doneAt));
  const [open, setOpen] = useState(false);
  const [state, save, saving] = useActionState<TodoState, FormData>(updateTodo.bind(null, t.id), {});

  const toggle = () =>
    startTransition(async () => {
      setDone(!done);
      await setTodoDone(t.id, !done);
    });

  const overdue = !done && t.dueOn && t.dueOn < today;
  const meta = [
    t.dueOn && (overdue ? `Overdue · ${dueLabel(t.dueOn, today)}` : dueLabel(t.dueOn, today)),
    !inGoal && t.goalTitle && `→ ${t.goalTitle}`,
    !inGoal && t.space?.name,
    done && t.doneBy && t.space && `done by ${t.doneBy}`,
  ].filter(Boolean);

  return (
    <li className={`flex flex-col py-1 ${pending ? "opacity-80" : ""}`}>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={toggle}
          aria-pressed={done}
          aria-label={`${t.title}: ${done ? "done" : "not done"}`}
          className="flex h-11 w-11 shrink-0 items-center justify-center"
        >
          <span
            className={`flex h-6 w-6 items-center justify-center rounded-md border-2 transition-colors ${
              done ? "border-todos bg-todos text-surface" : "border-border text-transparent"
            }`}
          >
            <Check size={16} strokeWidth={3} aria-hidden />
          </span>
        </button>
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left">
          <span className="flex min-w-0 flex-1 flex-col">
            <span className={`leading-snug ${done ? "text-muted line-through" : ""}`}>{t.title}</span>
            {meta.length > 0 && <span className={`text-sm ${overdue ? "text-notice" : "text-muted"}`}>{meta.join(" · ")}</span>}
          </span>
          {t.notes && !open && <span className="shrink-0 text-xs text-muted">notes</span>}
          <ChevronDown size={16} className={`shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
        </button>
      </div>

      {open && (
        <div className="mb-2 ml-14 flex flex-col gap-3">
          {t.notes && <Markdown className="text-sm text-muted">{t.notes}</Markdown>}
          <form action={save} className="flex flex-col gap-2">
            <input name="title" defaultValue={t.title} aria-label="To-do" className={ui.input} required maxLength={200} />
            <label className="flex items-center justify-between gap-3">
              <span className={ui.muted}>Due</span>
              <input type="date" name="due" defaultValue={t.dueOn ?? ""} className={`${ui.input} w-44`} />
            </label>
            <textarea name="notes" defaultValue={t.notes ?? ""} placeholder="Notes (Markdown)" rows={3} className={`${ui.input} h-auto py-2`} />
            {state.error && <p className={ui.notice}>{state.error}</p>}
            <div className="flex gap-2">
              <button className={`${ui.buttonQuiet} flex-1`} disabled={saving}>
                Save
              </button>
              <button
                type="button"
                onClick={() => startTransition(() => deleteTodo(t.id))}
                aria-label="Delete to-do"
                className={`${ui.buttonQuiet} text-muted`}
              >
                <Trash2 size={18} aria-hidden />
              </button>
            </div>
          </form>
        </div>
      )}
    </li>
  );
}
