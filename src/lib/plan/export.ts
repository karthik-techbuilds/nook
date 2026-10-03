import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { FORMAT, WEEKDAYS } from "./schema";

// The reverse of an import: a scope's current plan as a daybook.plan/v1 file.
// Re-importing it shows no changes. Ids become usernames again, and `extra`
// fields are spread back where they came from.

export type Section = "habits" | "goals" | "todos" | "meals" | "recipes" | "prep" | "groceries" | "guide";
const ALL: Section[] = ["habits", "goals", "todos", "meals", "recipes", "prep", "groceries", "guide"];

type Row = Record<string, unknown>;

// Leave out empty values so the file stays short and reads like a hand-written one.
const compact = (o: Row) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && !(Array.isArray(v) && !v.length)));
const withExtra = (o: Row, extra: unknown) => ({ ...compact(o), ...((extra as Row | null) ?? {}) });

export async function exportPlan(
  supabase: SupabaseClient,
  scope: { userId: string } | { groupId: string },
  sections: Section[] = ALL,
): Promise<Row | null> {
  const scopeId = "groupId" in scope ? scope.groupId : scope.userId;
  const isSpace = "groupId" in scope;
  const want = new Set(sections);
  const none = Promise.resolve({ data: [] as Row[] });
  // Only the sections asked for are loaded.
  const load = (section: Section, table: string, columns: string, order = "sort") =>
    want.has(section) ? supabase.from(table).select(columns).eq("scope_id", scopeId).order(order) : none;

  const [plan, habits, goals, todos, slots, recipes, prep, groceries, guide, members] = await Promise.all([
    supabase.from("plans").select("name, starts_on, targets, phases, meal_slots, notes, extra").eq("scope_id", scopeId).maybeSingle(),
    want.has("habits")
      ? supabase
          .from("habits")
          .select("key, name, schedule, time_of_day, minimum, protected, completion, measure, day_notes, from_week, notes, extra, habit_participants(user_id)")
          .eq("scope_id", scopeId)
          .is("archived_at", null)
          .order("sort")
      : none,
    load("goals", "goals", "key, title, target_date, habit_keys, done_at, notes, extra"),
    // Open to-dos only: re-importing them changes nothing, and done ones are history.
    want.has("todos")
      ? supabase.from("todos").select("title, due_on, goal_key, notes, extra").eq("scope_id", scopeId).is("done_at", null).order("created_at")
      : none,
    load("meals", "meal_slots", "weekday, slot, title, recipe_key, for_users, kcal, protein_g, notes, extra"),
    load("recipes", "recipes", "key, title, servings, minutes, ingredients, steps, tags, notes, extra", "key"),
    load("prep", "prep_tasks", "title, minutes, day, notes, extra"),
    load("groceries", "grocery_items", "name, qty, category, notes, extra"),
    load("guide", "guide_pages", "title, body"),
    isSpace ? supabase.from("group_members").select("user_id, profiles(username)").eq("group_id", scopeId) : none,
  ]);
  // Goals and to-dos can be added in the app before any plan is imported.
  if (!plan.data && !goals.data?.length && !todos.data?.length) return null;

  const usernameOf = new Map(
    (members.data ?? []).map((m: Row) => {
      const p = Array.isArray(m.profiles) ? m.profiles[0] : m.profiles;
      return [m.user_id as string, (p as Row | null)?.username as string];
    }),
  );
  const usernames = (ids: string[]) => ids.map((id) => usernameOf.get(id)).filter(Boolean);
  const p = (plan.data ?? { name: "Goals and to-dos" }) as Row;

  const out: Row = withExtra(
    {
      format: FORMAT,
      name: p.name,
      startsOn: p.starts_on,
      notes: p.notes,
      targets: Object.keys((p.targets as Row) ?? {}).length ? p.targets : undefined,
      phases: p.phases,
    },
    p.extra,
  );

  if (want.has("habits")) {
    out.habits = (habits.data ?? []).map((h: Row) =>
      withExtra(
        {
          key: h.key,
          name: h.name,
          schedule: h.schedule,
          time: (h.time_of_day as string | null)?.slice(0, 5),
          minimum: h.minimum,
          protected: h.protected || undefined,
          // { "type": "check" } is the default, so it's left out like other defaults.
          measure: (h.measure as Row)?.type === "check" ? undefined : h.measure,
          completion: isSpace ? h.completion : undefined,
          participants: isSpace ? usernames((h.habit_participants as Row[]).map((x) => x.user_id as string)) : undefined,
          dayNotes: Object.keys((h.day_notes as Row) ?? {}).length ? h.day_notes : undefined,
          fromWeek: h.from_week,
          notes: h.notes,
        },
        h.extra,
      ),
    );
  }

  if (want.has("meals")) {
    const days: Row = {};
    for (const d of WEEKDAYS) {
      const items = ((slots.data ?? []) as Row[]).filter((s) => s.weekday === d);
      if (!items.length) continue;
      days[d] = items.map((s) =>
        withExtra(
          {
            slot: s.slot,
            title: s.title,
            recipe: s.recipe_key,
            for: s.for_users ? usernames(s.for_users as string[]) : undefined,
            kcal: s.kcal,
            proteinG: s.protein_g,
            notes: s.notes,
          },
          s.extra,
        ),
      );
    }
    out.meals = { slots: p.meal_slots, days };
  }

  if (want.has("goals")) {
    out.goals = ((goals.data ?? []) as Row[]).map((g) =>
      withExtra(
        { key: g.key, title: g.title, by: g.target_date, habits: g.habit_keys, done: g.done_at ? true : undefined, notes: g.notes },
        g.extra,
      ),
    );
  }
  if (want.has("todos")) {
    out.todos = ((todos.data ?? []) as Row[]).map((t) =>
      withExtra({ title: t.title, due: t.due_on, goal: t.goal_key, notes: t.notes }, t.extra),
    );
  }

  const items = (data: unknown) => ((data ?? []) as Row[]).map(({ extra, ...r }) => withExtra(r, extra));
  if (want.has("recipes")) out.recipes = items(recipes.data);
  if (want.has("prep")) out.prep = items(prep.data);
  if (want.has("groceries")) out.groceries = items(groceries.data);
  if (want.has("guide")) out.guide = items(guide.data);

  return out;
}
