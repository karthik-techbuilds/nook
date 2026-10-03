import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { exportPlan } from "./plan/export";

// "Export all my data" (Settings): everything that's yours, as one JSON file.
// Each plan inside is a daybook.plan/v1 file that can be imported again.
// Shared spaces' plans are included because you take part in them, but only
// your own ticks are, never a housemate's.

const PAGE = 1000; // Supabase returns at most this many rows per request

// Reads every page of a query; `query(from, to)` must return a fresh, ordered query.
async function all<T>(query: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await query(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return rows;
  }
}

const one = <T,>(x: T | T[] | null): T | null => (Array.isArray(x) ? (x[0] ?? null) : x);

export async function exportMyData(supabase: SupabaseClient, userId: string) {
  const [profile, memberships, habitLogs, pauses, dayLogs, imports, archived, doneTodos] = await Promise.all([
    supabase.from("profiles").select("username, display_name, timezone, day_start_hour, created_at").eq("id", userId).single(),
    supabase
      .from("group_members")
      .select("role, joined_at, groups(id, name, group_members(profiles(username)))")
      .eq("user_id", userId)
      .order("joined_at"),
    all((a, b) =>
      supabase
        .from("habit_logs")
        .select("date, status, value, note, habits(key, name, group_id)")
        .eq("user_id", userId)
        .order("date")
        .order("id")
        .range(a, b),
    ),
    supabase.from("habit_pauses").select("starts_on, ends_on, reason, habits(key)").eq("user_id", userId).order("starts_on"),
    all((a, b) => supabase.from("day_logs").select("date, energy, sleep_hours, note").eq("user_id", userId).order("date").range(a, b)),
    supabase.from("plan_imports").select("name, group_id, created_at, raw").eq("imported_by", userId).order("created_at"),
    supabase.from("habits").select("key, name, group_id, archived_at").not("archived_at", "is", null).order("archived_at"),
    // Open to-dos and every goal are in the plans; finished to-dos are history, listed here.
    all((a, b) =>
      supabase.from("todos").select("title, notes, due_on, goal_key, group_id, done_at").not("done_at", "is", null).order("done_at").order("id").range(a, b),
    ),
  ]);

  const spaces = (memberships.data ?? []).flatMap((m) => {
    const g = one(m.groups) as { id: string; name: string; group_members: { profiles: unknown }[] } | null;
    if (!g) return [];
    const members = g.group_members.map((x) => (one(x.profiles) as { username: string } | null)?.username).filter(Boolean);
    return [{ id: g.id, name: g.name, role: m.role, joinedAt: m.joined_at, members }];
  });
  const spaceName = (groupId: string | null) => (groupId ? (spaces.find((s) => s.id === groupId)?.name ?? "a space you left") : null);

  const plans = [];
  for (const scope of [{ userId }, ...spaces.map((s) => ({ groupId: s.id }))]) {
    const plan = await exportPlan(supabase, scope);
    if (plan) plans.push({ space: "groupId" in scope ? spaceName(scope.groupId) : null, plan });
  }

  return {
    format: "daybook.export/v1",
    exportedAt: new Date().toISOString(),
    note: "space: null means private. Each plan can be imported again on the Import screen.",
    profile: profile.data,
    spaces: spaces.map((s) => ({ name: s.name, role: s.role, joinedAt: s.joinedAt, members: s.members })),
    plans,
    archivedHabits: (archived.data ?? []).map((h) => ({ space: spaceName(h.group_id), key: h.key, name: h.name, archivedAt: h.archived_at })),
    habitLogs: habitLogs.map((l) => {
      const h = one(l.habits as unknown) as { key: string; name: string; group_id: string | null } | null;
      return { date: l.date, habit: h?.key, habitName: h?.name, space: spaceName(h?.group_id ?? null), status: l.status, value: l.value, note: l.note };
    }),
    completedTodos: doneTodos.map((t) => ({ title: t.title, space: spaceName(t.group_id), due: t.due_on, goal: t.goal_key, notes: t.notes, doneAt: t.done_at })),
    pauses: (pauses.data ?? []).map((p) => ({
      from: p.starts_on,
      to: p.ends_on,
      habit: (one(p.habits as unknown) as { key: string } | null)?.key ?? "all habits",
      reason: p.reason,
    })),
    dayLogs,
    imports: (imports.data ?? []).map((i) => ({ name: i.name, space: spaceName(i.group_id), importedAt: i.created_at, file: i.raw })),
  };
}
