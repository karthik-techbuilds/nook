import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays } from "./dates";

// To-dos and goals: private or in a space, like everything else (docs/PLAN.md §1).

const one = <T,>(x: T | T[] | null): T | null => (Array.isArray(x) ? (x[0] ?? null) : x);
type SpaceRef = { id: string; name: string } | null;

export type Todo = {
  id: string;
  title: string;
  notes: string | null;
  dueOn: string | null;
  goalKey: string | null;
  goalTitle: string | null;
  space: SpaceRef;
  doneAt: string | null;
  doneBy: string | null;
};

// Open to-dos plus the ones done in the last week, so a tick doesn't vanish at once.
export async function loadTodos(supabase: SupabaseClient, today: string): Promise<Todo[]> {
  const [{ data: todos }, { data: goals }, { data: people }] = await Promise.all([
    supabase
      .from("todos")
      .select("id, title, notes, due_on, goal_key, scope_id, done_at, done_by, groups(id, name)")
      .or(`done_at.is.null,done_at.gte.${addDays(today, -7)}`)
      .order("due_on", { nullsFirst: false })
      .order("created_at"),
    supabase.from("goals").select("scope_id, key, title"),
    supabase.from("profiles").select("id, display_name"),
  ]);
  const goalTitle = new Map((goals ?? []).map((g) => [`${g.scope_id}/${g.key}`, g.title as string]));
  const nameOf = new Map((people ?? []).map((p) => [p.id, (p.display_name as string | null) ?? "someone"]));
  return (todos ?? []).map((t) => ({
    id: t.id,
    title: t.title,
    notes: t.notes,
    dueOn: t.due_on,
    goalKey: t.goal_key,
    goalTitle: t.goal_key ? (goalTitle.get(`${t.scope_id}/${t.goal_key}`) ?? null) : null,
    space: one(t.groups as SpaceRef | SpaceRef[]),
    doneAt: t.done_at,
    doneBy: t.done_by ? (nameOf.get(t.done_by) ?? null) : null,
  }));
}

// Overdue first, then today, then anytime (no date), then later.
export function groupTodos(todos: Todo[], today: string) {
  const open = todos.filter((t) => !t.doneAt);
  return {
    overdue: open.filter((t) => t.dueOn && t.dueOn < today),
    today: open.filter((t) => t.dueOn === today),
    anytime: open.filter((t) => !t.dueOn),
    later: open.filter((t) => t.dueOn && t.dueOn > today),
    done: todos.filter((t) => t.doneAt).sort((a, b) => b.doneAt!.localeCompare(a.doneAt!)),
  };
}

export type Goal = {
  id: string;
  key: string;
  title: string;
  targetDate: string | null;
  habitKeys: string[];
  notes: string | null;
  space: SpaceRef;
  scopeId: string;
  doneAt: string | null;
};

export async function loadGoals(supabase: SupabaseClient): Promise<Goal[]> {
  const { data } = await supabase
    .from("goals")
    .select("id, key, title, target_date, habit_keys, notes, scope_id, done_at, groups(id, name)")
    .order("done_at", { nullsFirst: true })
    .order("target_date", { nullsFirst: false })
    .order("sort");
  return (data ?? []).map((g) => ({
    id: g.id,
    key: g.key,
    title: g.title,
    targetDate: g.target_date,
    habitKeys: g.habit_keys,
    notes: g.notes,
    space: one(g.groups as SpaceRef | SpaceRef[]),
    scopeId: g.scope_id,
    doneAt: g.done_at,
  }));
}

// "Lose 6 kg" → "lose-6-kg", made unique within the scope.
export function goalKey(title: string, taken: string[], fallback = "goal") {
  const base =
    title
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 32)
      .replace(/-+$/, "") || fallback;
  const used = new Set(taken);
  if (!used.has(base)) return base;
  for (let i = 2; ; i++) if (!used.has(`${base}-${i}`)) return `${base}-${i}`;
}
