import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { FORMAT, WEEKDAYS } from "./schema";

// The reverse of an import: a scope's current plan as a daybook.plan/v1 file.
// Re-importing it shows no changes. Ids become usernames again, and `extra`
// fields are spread back where they came from.

export type Section = "habits" | "meals" | "recipes" | "prep" | "groceries" | "guide";
const ALL: Section[] = ["habits", "meals", "recipes", "prep", "groceries", "guide"];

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

  const [plan, habits, slots, recipes, prep, groceries, guide, members] = await Promise.all([
    supabase.from("plans").select("name, starts_on, targets, phases, meal_slots, notes, extra").eq("scope_id", scopeId).maybeSingle(),
    want.has("habits")
      ? supabase
          .from("habits")
          .select("key, name, schedule, time_of_day, minimum, protected, completion, measure, notes, extra, habit_participants(user_id)")
          .eq("scope_id", scopeId)
          .is("archived_at", null)
          .order("sort")
      : none,
    load("meals", "meal_slots", "weekday, slot, title, recipe_key, for_users, notes, extra"),
    load("recipes", "recipes", "key, title, servings, minutes, ingredients, steps, tags, notes, extra", "key"),
    load("prep", "prep_tasks", "title, minutes, day, notes, extra"),
    load("groceries", "grocery_items", "name, qty, category, notes, extra"),
    load("guide", "guide_pages", "title, body"),
    isSpace ? supabase.from("group_members").select("user_id, profiles(username)").eq("group_id", scopeId) : none,
  ]);
  if (!plan.data) return null;

  const usernameOf = new Map(
    (members.data ?? []).map((m: Row) => {
      const p = Array.isArray(m.profiles) ? m.profiles[0] : m.profiles;
      return [m.user_id as string, (p as Row | null)?.username as string];
    }),
  );
  const usernames = (ids: string[]) => ids.map((id) => usernameOf.get(id)).filter(Boolean);
  const p = plan.data as Row;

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
          measure: (h.measure as Row)?.type === "check" ? undefined : h.measure,
          completion: isSpace ? h.completion : undefined,
          participants: isSpace ? usernames((h.habit_participants as Row[]).map((x) => x.user_id as string)) : undefined,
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
            notes: s.notes,
          },
          s.extra,
        ),
      );
    }
    out.meals = { slots: p.meal_slots, days };
  }

  const items = (data: unknown) => ((data ?? []) as Row[]).map(({ extra, ...r }) => withExtra(r, extra));
  if (want.has("recipes")) out.recipes = items(recipes.data);
  if (want.has("prep")) out.prep = items(prep.data);
  if (want.has("groceries")) out.groceries = items(groceries.data);
  if (want.has("guide")) out.guide = items(guide.data);

  return out;
}
