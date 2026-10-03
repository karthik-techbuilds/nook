import { z } from "zod";
import { WEEKDAYS, type Weekday } from "./weekdays";

// The daybook.plan/v1 file format. Reference for people and for Claude: docs/plan-format.md.
//
// Fields exist only where the app acts on them. Every object also accepts
// fields this schema doesn't know: they're kept in `extra` and shown as detail,
// so nothing written in a plan is lost.

export const FORMAT = "daybook.plan/v1";
export { WEEKDAYS, type Weekday };

const weekday = z.enum(WEEKDAYS, { error: 'use a short weekday: "mon", "tue" … "sun"' });
const key = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]{0,39}$/, 'use lowercase letters, numbers and dashes, e.g. "post-meal-walk"');
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'use 24-hour time, e.g. "07:45"');
const text = z.string().trim().min(1, "can't be empty");
const markdown = z.string().optional();
const count = z.int().min(0);
const date = z.iso.date({ error: 'use a date like "2026-10-05"' });

// An object that keeps unknown fields, moved into `extra`.
function loose<T extends z.ZodRawShape>(shape: T) {
  const known = new Set(Object.keys(shape));
  return z.looseObject(shape).transform((value) => {
    const fields: Record<string, unknown> = {};
    const extra: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) (known.has(k) ? fields : extra)[k] = v;
    return { ...(fields as z.output<z.ZodObject<T>>), extra };
  });
}

export const scheduleSchema = z.union(
  [
    z.literal("daily"),
    z.strictObject({ days: z.array(weekday).min(1) }),
    z.strictObject({ perWeek: z.int().min(1).max(7) }),
  ],
  { error: 'use "daily", { "days": ["mon", "wed"] } or { "perWeek": 3 }' },
);
export type Schedule = z.output<typeof scheduleSchema>;

export const measureSchema = z.discriminatedUnion(
  "type",
  [
    z.strictObject({ type: z.literal("check") }),
    z.strictObject({ type: z.literal("count"), target: z.int().min(1), unit: z.string().optional() }),
  ],
  { error: 'use { "type": "check" } or { "type": "count", "target": 3, "unit": "walks" }' },
);
export type Measure = z.output<typeof measureSchema>;

const habit = loose({
  key,
  name: text,
  schedule: scheduleSchema.default("daily"),
  time: time.optional(),
  minimum: z.string().optional(),
  protected: z.boolean().optional(),
  completion: z.enum(["each", "any"], { error: 'use "each" or "any"' }).optional(),
  measure: measureSchema.optional(),
  participants: z.array(z.string()).optional(),
  dayNotes: z.partialRecord(weekday, z.string()).optional(),
  fromWeek: z.int().min(1, "weeks count from 1").optional(),
  notes: markdown,
});

const mealSlot = loose({
  slot: text,
  title: text,
  recipe: key.optional(),
  for: z.array(z.string()).min(1).optional(),
  kcal: z.number().min(0).optional(),
  proteinG: z.number().min(0).optional(),
  notes: markdown,
});

const meals = loose({
  slots: z.array(text).min(1).optional(),
  days: z.partialRecord(weekday, z.array(mealSlot)),
});

const recipe = loose({
  key,
  title: text,
  servings: z.int().min(1).optional(),
  minutes: count.optional(),
  ingredients: z.array(z.string()).optional(),
  steps: markdown,
  tags: z.array(z.string()).optional(),
  notes: markdown,
});

const prepTask = loose({
  title: text,
  minutes: count.optional(),
  day: weekday.optional(),
  notes: markdown,
});

const grocery = loose({
  name: text,
  qty: z.union([z.string(), z.number()]).transform(String).optional(),
  category: z.string().optional(),
  notes: markdown,
});

const goal = loose({
  key,
  title: text,
  by: date.optional(),
  habits: z.array(key).optional(),
  done: z.boolean().optional(),
  notes: markdown,
});

const todo = loose({
  title: text,
  due: date.optional(),
  goal: key.optional(),
  notes: markdown,
});

const guidePage = z.looseObject({ title: text, body: z.string() });

const phase = z.looseObject({
  name: text,
  weeks: z.tuple([z.int().min(1), z.int().min(1)], { error: "use [first week, last week], e.g. [1, 5]" }),
  focus: z.string().optional(),
  notes: markdown,
});

const targets = z.looseObject({
  kcal: z.number().positive().optional(),
  proteinG: z.number().positive().optional(),
  waterL: z.number().positive().optional(),
});

export const planSchema = loose({
  format: z.literal(FORMAT, { error: `must be "${FORMAT}"` }),
  name: text,
  startsOn: date.optional(),
  notes: markdown,
  targets: targets.optional(),
  phases: z.array(phase).optional(),
  habits: z.array(habit).optional(),
  meals: meals.optional(),
  recipes: z.array(recipe).optional(),
  prep: z.array(prepTask).optional(),
  groceries: z.array(grocery).optional(),
  guide: z.array(guidePage).optional(),
  goals: z.array(goal).optional(),
  todos: z.array(todo).optional(),
}).superRefine((plan, ctx) => {
  const dupes = (items: { [k: string]: unknown }[] | undefined, field: string, path: string) => {
    const seen = new Set<unknown>();
    items?.forEach((item, i) => {
      if (seen.has(item[field])) {
        ctx.addIssue({ code: "custom", path: [path, i, field], message: `"${item[field]}" is used twice` });
      }
      seen.add(item[field]);
    });
  };
  dupes(plan.habits, "key", "habits");
  dupes(plan.recipes, "key", "recipes");
  dupes(plan.guide, "title", "guide");
  dupes(plan.goals, "key", "goals");
  dupes(plan.todos, "title", "todos");
  plan.phases?.forEach((p, i) => {
    if (p.weeks[0] > p.weeks[1]) {
      ctx.addIssue({ code: "custom", path: ["phases", i, "weeks"], message: "first week is after last week" });
    }
  });
});

export type Plan = z.output<typeof planSchema>;
export type PlanHabit = NonNullable<Plan["habits"]>[number];
export type PlanGoal = NonNullable<Plan["goals"]>[number];
