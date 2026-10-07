"use client";

import { useActionState } from "react";
import { Plus } from "lucide-react";
import { addGrocery, addMeal, addPrep, type AddState } from "./actions";
import { ui } from "@/components/ui";
import { DAY_LONG } from "@/lib/plan/describe";
import { WEEKDAYS } from "@/lib/plan/schema";

type Where = { id: string; label: string };
type Common = { where: string; destinations?: Where[] };

function Field({ destinations, where }: Common) {
  // Only offered when there is nothing yet and you can choose who it's for.
  if (!destinations || destinations.length < 2) return <input type="hidden" name="where" value={where} />;
  return (
    <select name="where" aria-label="For" defaultValue={where} className={ui.input}>
      {destinations.map((d) => (
        <option key={d.id} value={d.id}>
          {d.label}
        </option>
      ))}
    </select>
  );
}

const submit = (pending: boolean, label: string) => (
  <button aria-label={label} disabled={pending} className={`${ui.buttonTone} shrink-0 bg-meals px-3`}>
    <Plus size={20} aria-hidden />
  </button>
);

const dayOptions = WEEKDAYS.map((d) => (
  <option key={d} value={d}>
    {DAY_LONG[d]}
  </option>
));

// A fresh form after each add clears the fields.
export function MealAdd({ slots, today, ...common }: Common & { slots: string[]; today: string }) {
  const [state, action, pending] = useActionState<AddState, FormData>(addMeal, {});
  return (
    <form key={state.added ?? 0} action={action} className={`${ui.card} flex flex-col gap-2`}>
      <div className="flex gap-2">
        <input name="title" placeholder="Add a meal" aria-label="Meal" className={ui.input} required maxLength={120} />
        {submit(pending, "Add meal")}
      </div>
      <div className="flex gap-2">
        <select name="weekday" aria-label="Day" defaultValue={today} className={`${ui.input} flex-1`}>
          {dayOptions}
        </select>
        <select name="slot" aria-label="Meal" defaultValue={slots.includes("dinner") ? "dinner" : slots[0]} className={`${ui.input} flex-1`}>
          {slots.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>
      <Field {...common} />
      {state.error && <p className={ui.notice}>{state.error}</p>}
    </form>
  );
}

export function PrepAdd(common: Common) {
  const [state, action, pending] = useActionState<AddState, FormData>(addPrep, {});
  return (
    <form key={state.added ?? 0} action={action} className={`${ui.card} flex flex-col gap-2`}>
      <div className="flex gap-2">
        <input name="title" placeholder="Add a prep step" aria-label="Prep step" className={ui.input} required maxLength={160} />
        {submit(pending, "Add prep step")}
      </div>
      <div className="flex gap-2">
        <select name="day" aria-label="Day" defaultValue="" className={`${ui.input} flex-1`}>
          <option value="">Any day</option>
          {dayOptions}
        </select>
        <input name="minutes" type="number" inputMode="numeric" min={0} max={999} placeholder="Minutes" aria-label="Minutes" className={`${ui.input} flex-1`} />
      </div>
      <Field {...common} />
      {state.error && <p className={ui.notice}>{state.error}</p>}
    </form>
  );
}

export function GroceryAdd(common: Common) {
  const [state, action, pending] = useActionState<AddState, FormData>(addGrocery, {});
  return (
    <form key={state.added ?? 0} action={action} className={`${ui.card} flex flex-col gap-2`}>
      <div className="flex gap-2">
        <input name="name" placeholder="Add an item" aria-label="Item" className={ui.input} required maxLength={120} />
        {submit(pending, "Add item")}
      </div>
      <div className="flex gap-2">
        <input name="qty" placeholder="Amount" aria-label="Amount" className={`${ui.input} flex-1`} maxLength={40} />
        <input name="category" placeholder="Aisle" aria-label="Aisle" className={`${ui.input} flex-1`} maxLength={40} />
      </div>
      <Field {...common} />
      {state.error && <p className={ui.notice}>{state.error}</p>}
    </form>
  );
}
