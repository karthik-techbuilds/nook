import type { Plan, PlanHabit } from "./schema";

// What's already in the destination scope, loaded before an import.
export type CurrentState = {
  habits: {
    key: string;
    name: string;
    schedule: unknown;
    time_of_day: string | null;
    minimum: string | null;
    protected: boolean;
    completion: string;
    measure: unknown;
    day_notes: unknown;
    from_week: number | null;
    notes: string | null;
    archived_at: string | null;
  }[];
  goals: { key: string; done_at: string | null }[];
  openTodoTitles: string[];
  startsOn: string | null;
  recipeKeys: string[];
  guideTitles: string[];
  counts: { meals: number; prep: number; groceries: number };
};

// Members of the destination: who `for` and `participants` may name.
export type Member = { id: string; username: string | null };

export type Preview = {
  habits?: { added: string[]; changed: { name: string; fields: string[] }[]; archived: string[]; restored: string[]; unchanged: number };
  recipes?: { added: string[]; updated: string[] };
  guide?: { added: string[]; updated: string[] };
  goals?: { added: string[]; updated: string[]; achieved: string[]; reopened: string[] };
  todos?: { added: string[]; alreadyOpen: number };
  meals?: { before: number; after: number };
  prep?: { before: number; after: number; minutes: number };
  groceries?: { before: number; after: number };
  plan: { startsOn?: string; phases?: number; targets?: boolean };
  warnings: string[];
};

// Stable JSON so {a,b} and {b,a} compare equal.
const canon = (v: unknown): string =>
  JSON.stringify(v, (_, x) =>
    x && typeof x === "object" && !Array.isArray(x)
      ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b)))
      : x,
  );

const HABIT_FIELDS: [label: string, next: (h: PlanHabit) => unknown, prev: (h: CurrentState["habits"][number]) => unknown][] = [
  ["name", (h) => h.name, (h) => h.name],
  ["schedule", (h) => h.schedule, (h) => h.schedule],
  ["time", (h) => h.time ?? null, (h) => h.time_of_day?.slice(0, 5) ?? null],
  ["minimum", (h) => h.minimum ?? null, (h) => h.minimum],
  ["protected", (h) => h.protected ?? false, (h) => h.protected],
  ["completion", (h) => h.completion ?? "each", (h) => h.completion],
  ["measure", (h) => h.measure ?? { type: "check" }, (h) => h.measure],
  ["day notes", (h) => h.dayNotes ?? {}, (h) => h.day_notes ?? {}],
  ["start week", (h) => h.fromWeek ?? null, (h) => h.from_week],
];

// Notes left out of the file are kept (they may have been written in the app); "" clears them.
const notesChange = (next: string | undefined, prev: string | null) => next !== undefined && (next || null) !== prev;

export function computePreview(plan: Plan, current: CurrentState, isSpace: boolean): Preview {
  const warnings: string[] = [];
  const preview: Preview = {
    plan: { startsOn: plan.startsOn, phases: plan.phases?.length, targets: Boolean(plan.targets) },
    warnings,
  };

  if (plan.habits) {
    const byKey = new Map(current.habits.map((h) => [h.key, h]));
    const incoming = new Set(plan.habits.map((h) => h.key));
    const result: NonNullable<Preview["habits"]> = { added: [], changed: [], archived: [], restored: [], unchanged: 0 };
    for (const h of plan.habits) {
      const prev = byKey.get(h.key);
      if (!prev) {
        result.added.push(h.name);
        continue;
      }
      if (prev.archived_at) result.restored.push(h.name);
      const fields = HABIT_FIELDS.filter(([, next, old]) => canon(next(h)) !== canon(old(prev))).map(([f]) => f);
      if (notesChange(h.notes, prev.notes)) fields.push("notes");
      if (fields.length) result.changed.push({ name: h.name, fields });
      else if (!prev.archived_at) result.unchanged++;
    }
    result.archived = current.habits.filter((h) => !h.archived_at && !incoming.has(h.key)).map((h) => h.name);
    preview.habits = result;

    if (!isSpace && plan.habits.some((h) => h.completion || h.participants)) {
      warnings.push("“completion” and “participants” only apply in a shared space, so they're ignored for your own plan.");
    }
    if (plan.habits.some((h) => h.fromWeek && h.fromWeek > 1) && !(plan.startsOn ?? current.startsOn)) {
      warnings.push("“fromWeek” counts from the plan's “startsOn”, which isn't set, so those habits start now.");
    }
  }

  if (plan.goals) {
    const existing = new Map(current.goals.map((g) => [g.key, g]));
    const result: NonNullable<Preview["goals"]> = { added: [], updated: [], achieved: [], reopened: [] };
    for (const g of plan.goals) {
      const prev = existing.get(g.key);
      (prev ? result.updated : result.added).push(g.title);
      if (g.done && !prev?.done_at) result.achieved.push(g.title);
      if (g.done === false && prev?.done_at) result.reopened.push(g.title);
    }
    preview.goals = result;
    const habitKeys = new Set([...current.habits.map((h) => h.key), ...(plan.habits?.map((h) => h.key) ?? [])]);
    const unknown = [...new Set(plan.goals.flatMap((g) => g.habits ?? []).filter((k) => !habitKeys.has(k)))];
    if (unknown.length) warnings.push(`Goals link to habits that don't exist here: ${unknown.join(", ")}.`);
  }

  if (plan.todos) {
    const open = new Set(current.openTodoTitles);
    preview.todos = {
      added: plan.todos.filter((t) => !open.has(t.title)).map((t) => t.title),
      alreadyOpen: plan.todos.filter((t) => open.has(t.title)).length,
    };
    const goalKeys = new Set([...current.goals.map((g) => g.key), ...(plan.goals?.map((g) => g.key) ?? [])]);
    const unknown = [...new Set(plan.todos.flatMap((t) => (t.goal && !goalKeys.has(t.goal) ? [t.goal] : [])))];
    if (unknown.length) warnings.push(`To-dos link to goals that don't exist here: ${unknown.join(", ")}.`);
  }

  if (plan.recipes) {
    const existing = new Set(current.recipeKeys);
    preview.recipes = {
      added: plan.recipes.filter((r) => !existing.has(r.key)).map((r) => r.title),
      updated: plan.recipes.filter((r) => existing.has(r.key)).map((r) => r.title),
    };
  }

  if (plan.guide) {
    const existing = new Set(current.guideTitles);
    preview.guide = {
      added: plan.guide.filter((g) => !existing.has(g.title)).map((g) => g.title),
      updated: plan.guide.filter((g) => existing.has(g.title)).map((g) => g.title),
    };
  }

  if (plan.meals) {
    const slots = Object.values(plan.meals.days).flat();
    preview.meals = { before: current.counts.meals, after: slots.length };
    const knownRecipes = new Set([...current.recipeKeys, ...(plan.recipes?.map((r) => r.key) ?? [])]);
    const missing = [...new Set(slots.filter((s) => s.recipe && !knownRecipes.has(s.recipe)).map((s) => s.recipe))];
    if (missing.length) warnings.push(`Meals link to recipes that don't exist yet: ${missing.join(", ")}.`);
    if (plan.meals.slots) {
      const named = new Set(plan.meals.slots);
      const odd = [...new Set(slots.map((s) => s.slot).filter((s) => !named.has(s)))];
      if (odd.length) warnings.push(`Meal slots not in the "slots" list: ${odd.join(", ")}. They'll show after the listed ones.`);
    }
    if (!isSpace && slots.some((s) => s.for)) warnings.push("“for” only applies in a shared space, so it's ignored.");
  }

  if (plan.prep) {
    preview.prep = {
      before: current.counts.prep,
      after: plan.prep.length,
      minutes: plan.prep.reduce((sum, t) => sum + (t.minutes ?? 0), 0),
    };
  }
  if (plan.groceries) preview.groceries = { before: current.counts.groceries, after: plan.groceries.length };

  const kcal = plan.targets?.kcal;
  if (kcal !== undefined && kcal < 1200) {
    warnings.push(`A ${kcal} kcal daily target is very low. Check it with a doctor or dietitian before following it.`);
  }

  return preview;
}

// Usernames in `for` / `participants` that aren't members of the destination.
export function unknownUsernames(plan: Plan, members: Member[]): string[] {
  const known = new Set(members.map((m) => m.username).filter(Boolean));
  const named = [
    ...(plan.habits?.flatMap((h) => h.participants ?? []) ?? []),
    ...Object.values(plan.meals?.days ?? {}).flat().flatMap((s) => s.for ?? []),
  ].map((u) => u.replace(/^@/, "").toLowerCase());
  return [...new Set(named.filter((u) => !known.has(u)))];
}

// The shape apply_plan() expects: usernames resolved to ids, space-only fields
// dropped for personal plans.
export function toDbPlan(plan: Plan, members: Member[], isSpace: boolean) {
  const idOf = new Map(members.map((m) => [m.username, m.id]));
  const ids = (names: string[]) => names.map((u) => idOf.get(u.replace(/^@/, "").toLowerCase())).filter(Boolean);

  return {
    ...plan,
    habits: plan.habits?.map(({ participants, completion, ...h }) => ({
      ...h,
      ...(isSpace && completion ? { completion } : {}),
      ...(isSpace && participants ? { participantIds: ids(participants) } : {}),
    })),
    meals: plan.meals && {
      ...plan.meals,
      days: Object.fromEntries(
        Object.entries(plan.meals.days).map(([day, slots]) => [
          day,
          slots.map(({ for: forNames, ...s }) => ({
            ...s,
            ...(isSpace && forNames ? { forUserIds: ids(forNames) } : {}),
          })),
        ]),
      ),
    },
  };
}

export function summarize(p: Preview) {
  return {
    habits: p.habits && { added: p.habits.added.length, changed: p.habits.changed.length, archived: p.habits.archived.length },
    meals: p.meals?.after,
    recipes: p.recipes && p.recipes.added.length + p.recipes.updated.length,
    prep: p.prep?.after,
    groceries: p.groceries?.after,
    guide: p.guide && p.guide.added.length + p.guide.updated.length,
    goals: p.goals && p.goals.added.length + p.goals.updated.length,
    todos: p.todos?.added.length,
  };
}
