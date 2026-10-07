"use client";

import { useActionState, useState, useTransition } from "react";
import { Pencil, Plus } from "lucide-react";
import { addHabit, archiveHabit, updateHabit, type HabitState } from "./actions";
import { ui } from "@/components/ui";
import { DAY_LONG } from "@/lib/plan/describe";
import { WEEKDAYS, type Measure, type Schedule } from "@/lib/plan/schema";

type Where = { id: string; label: string };

const chip =
  "flex h-11 items-center rounded-full border border-border px-3 text-sm text-muted peer-checked:border-accent peer-checked:bg-accent-soft peer-checked:text-accent peer-focus-visible:ring-2 peer-focus-visible:ring-accent";

export type HabitInitial = { id: string; name: string; schedule: Schedule; time: string | null; measure: Measure; minimum: string | null };

// Add (no `habit`) or edit. Everything past the name is optional.
function HabitForm({ habit, destinations, onDone }: { habit?: HabitInitial; destinations: Where[]; onDone: () => void }) {
  const [schedule, setSchedule] = useState(habit ? (typeof habit.schedule === "string" ? "daily" : "days" in habit.schedule ? "days" : "perWeek") : "daily");
  const [measure, setMeasure] = useState<string>(habit?.measure.type ?? "check");
  const [state, action, pending] = useActionState<HabitState, FormData>(async (prev, form) => {
    const next = habit ? await updateHabit(habit.id, prev, form) : await addHabit(prev, form);
    if (next.added) onDone();
    return next;
  }, {});
  const days = habit && typeof habit.schedule === "object" && "days" in habit.schedule ? habit.schedule.days : [];
  const perWeek = habit && typeof habit.schedule === "object" && "perWeek" in habit.schedule ? habit.schedule.perWeek : 3;
  const count = habit?.measure.type === "count" ? habit.measure : null;
  const [removing, startRemove] = useTransition();

  return (
    <form action={action} className={`${ui.card} flex flex-col gap-3`}>
      <label className="flex flex-col gap-1.5">
        <span className={ui.label}>Habit</span>
        <input name="name" defaultValue={habit?.name} placeholder="e.g. Walk after dinner" className={ui.input} required maxLength={80} autoFocus />
      </label>

      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1.5">
          <span className={ui.label}>How often</span>
          <select name="schedule" value={schedule} onChange={(e) => setSchedule(e.target.value)} className={ui.input}>
            <option value="daily">Every day</option>
            <option value="days">Certain days</option>
            <option value="perWeek">Times a week</option>
          </select>
        </label>
        <label className="flex flex-col gap-1.5">
          <span className={ui.label}>Time (optional)</span>
          <input type="time" name="time" defaultValue={habit?.time?.slice(0, 5) ?? ""} className={ui.input} />
        </label>
      </div>

      {schedule === "days" && (
        <fieldset className="flex flex-wrap gap-2">
          <legend className="sr-only">Days</legend>
          {WEEKDAYS.map((d) => (
            <label key={d} className="cursor-pointer">
              <input type="checkbox" name="days" value={d} defaultChecked={days.includes(d)} className="peer sr-only" />
              <span className={chip}>{DAY_LONG[d].slice(0, 3)}</span>
            </label>
          ))}
        </fieldset>
      )}
      {schedule === "perWeek" && (
        <label className="flex flex-col gap-1.5">
          <span className={ui.label}>Times a week</span>
          <input type="number" name="perWeek" min={1} max={7} defaultValue={perWeek} className={ui.input} required />
        </label>
      )}

      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1.5">
          <span className={ui.label}>Track as</span>
          <select name="measure" value={measure} onChange={(e) => setMeasure(e.target.value)} className={ui.input}>
            <option value="check">Done or not</option>
            <option value="count">A count</option>
          </select>
        </label>
        {!habit && destinations.length > 1 && (
          <label className="flex flex-col gap-1.5">
            <span className={ui.label}>For</span>
            <select name="where" defaultValue="me" className={ui.input}>
              {destinations.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {measure === "count" && (
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1.5">
            <span className={ui.label}>Target</span>
            <input type="number" name="target" min={1} defaultValue={count?.target ?? 3} className={ui.input} required />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className={ui.label}>Unit (optional)</span>
            <input name="unit" defaultValue={count?.unit} placeholder="glasses" className={ui.input} maxLength={20} />
          </label>
        </div>
      )}

      <label className="flex flex-col gap-1.5">
        <span className={ui.label}>Minimum version (optional)</span>
        <input name="minimum" defaultValue={habit?.minimum ?? ""} placeholder="On a bad day: 5 minutes still counts" className={ui.input} maxLength={120} />
      </label>

      {state.error && <p className={ui.notice}>{state.error}</p>}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={onDone} className={ui.buttonQuiet}>
          Cancel
        </button>
        <button className={ui.button} disabled={pending}>
          {habit ? "Save" : "Add habit"}
        </button>
      </div>
      {habit && (
        <button
          type="button"
          disabled={removing}
          onClick={() => {
            if (confirm("Remove this habit? Its history is kept, but it leaves your lists.")) startRemove(() => archiveHabit(habit.id));
          }}
          className="h-11 text-sm font-medium text-notice"
        >
          Remove habit
        </button>
      )}
    </form>
  );
}

// Collapsed to a button until needed.
export function HabitAdd({ destinations, primary }: { destinations: Where[]; primary?: boolean }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={`${primary ? ui.button : ui.buttonQuiet} w-full`}>
        <Plus size={18} aria-hidden />
        Add a habit
      </button>
    );
  }
  return <HabitForm destinations={destinations} onDone={() => setOpen(false)} />;
}

export function HabitEdit({ habit }: { habit: HabitInitial }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={`${ui.buttonQuiet} w-full`}>
        <Pencil size={16} aria-hidden />
        Edit habit
      </button>
    );
  }
  return <HabitForm habit={habit} destinations={[]} onDone={() => setOpen(false)} />;
}
