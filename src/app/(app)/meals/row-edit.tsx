"use client";

import { useActionState, useState, useTransition } from "react";
import { Pencil } from "lucide-react";
import { deleteRow, updateGrocery, updateMeal, updatePrep, type AddState } from "./actions";
import { ui } from "@/components/ui";
import { DAY_LONG } from "@/lib/plan/describe";
import { WEEKDAYS } from "@/lib/plan/schema";

type Table = "meal_slots" | "prep_tasks" | "grocery_items";

// A pencil that opens an inline form: change the row, or delete it.
function Editor({
  id,
  table,
  label,
  save,
  children,
}: {
  id: string;
  table: Table;
  label: string;
  save: (id: string, prev: AddState, form: FormData) => Promise<AddState>;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [removing, startRemove] = useTransition();
  const [state, action, pending] = useActionState<AddState, FormData>(async (prev, form) => {
    const next = await save(id, prev, form);
    if (next.added) setOpen(false);
    return next;
  }, {});

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} aria-label={`Edit ${label}`} className="flex h-11 w-11 shrink-0 items-center justify-center text-muted">
        <Pencil size={16} aria-hidden />
      </button>
    );
  }

  return (
    <form action={action} className="flex basis-full flex-col gap-2 py-1">
      {children}
      {state.error && <p className={ui.notice}>{state.error}</p>}
      <div className="grid grid-cols-3 gap-2">
        <button type="button" onClick={() => setOpen(false)} className={ui.buttonQuiet}>
          Cancel
        </button>
        <button
          type="button"
          disabled={removing}
          onClick={() => {
            if (confirm(`Delete "${label}"?`)) startRemove(() => deleteRow(table, id));
          }}
          className={`${ui.buttonQuiet} text-notice`}
        >
          Delete
        </button>
        <button className={ui.button} disabled={pending}>
          Save
        </button>
      </div>
    </form>
  );
}

export function MealEdit({ meal, slots }: { meal: { id: string; title: string; weekday: string; slot: string }; slots: string[] }) {
  const options = slots.includes(meal.slot) ? slots : [...slots, meal.slot];
  return (
    <Editor id={meal.id} table="meal_slots" label={meal.title} save={updateMeal}>
      <input name="title" defaultValue={meal.title} aria-label="Meal" className={ui.input} required maxLength={120} />
      <div className="flex gap-2">
        <select name="weekday" aria-label="Day" defaultValue={meal.weekday} className={`${ui.input} flex-1`}>
          {WEEKDAYS.map((d) => (
            <option key={d} value={d}>
              {DAY_LONG[d]}
            </option>
          ))}
        </select>
        <select name="slot" aria-label="Meal" defaultValue={meal.slot} className={`${ui.input} flex-1`}>
          {options.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>
    </Editor>
  );
}

export function PrepEdit({ task }: { task: { id: string; title: string; day: string | null; minutes: number | null } }) {
  return (
    <Editor id={task.id} table="prep_tasks" label={task.title} save={updatePrep}>
      <input name="title" defaultValue={task.title} aria-label="Prep step" className={ui.input} required maxLength={160} />
      <div className="flex gap-2">
        <select name="day" aria-label="Day" defaultValue={task.day ?? ""} className={`${ui.input} flex-1`}>
          <option value="">Any day</option>
          {WEEKDAYS.map((d) => (
            <option key={d} value={d}>
              {DAY_LONG[d]}
            </option>
          ))}
        </select>
        <input name="minutes" type="number" inputMode="numeric" min={0} max={999} defaultValue={task.minutes ?? ""} placeholder="Minutes" aria-label="Minutes" className={`${ui.input} flex-1`} />
      </div>
    </Editor>
  );
}

export function GroceryEdit({ item }: { item: { id: string; name: string; qty: string | null; category: string | null } }) {
  return (
    <Editor id={item.id} table="grocery_items" label={item.name} save={updateGrocery}>
      <input name="name" defaultValue={item.name} aria-label="Item" className={ui.input} required maxLength={120} />
      <div className="flex gap-2">
        <input name="qty" defaultValue={item.qty ?? ""} placeholder="Amount" aria-label="Amount" className={`${ui.input} flex-1`} maxLength={40} />
        <input name="category" defaultValue={item.category ?? ""} placeholder="Aisle" aria-label="Aisle" className={`${ui.input} flex-1`} maxLength={40} />
      </div>
    </Editor>
  );
}
