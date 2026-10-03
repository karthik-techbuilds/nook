import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CurrentState, Member } from "./preview";

export type Destination = { id: string; label: string; isSpace: boolean };

// "me" plus every space you belong to.
export async function loadDestinations(supabase: SupabaseClient): Promise<Destination[]> {
  const { data: spaces } = await supabase.from("groups").select("id, name").order("created_at");
  return [
    { id: "me", label: "Just me (private)", isSpace: false },
    ...(spaces ?? []).map((s) => ({ id: s.id as string, label: `${s.name} (shared)`, isSpace: true })),
  ];
}

export async function loadCurrentState(supabase: SupabaseClient, scopeId: string): Promise<CurrentState> {
  const count = (table: string) =>
    supabase.from(table).select("id", { count: "exact", head: true }).eq("scope_id", scopeId);
  const [habits, goals, todos, plan, recipes, guide, meals, prep, groceries] = await Promise.all([
    supabase
      .from("habits")
      .select("key, name, schedule, time_of_day, minimum, protected, completion, measure, day_notes, from_week, notes, archived_at")
      .eq("scope_id", scopeId),
    supabase.from("goals").select("key, done_at").eq("scope_id", scopeId),
    supabase.from("todos").select("title").eq("scope_id", scopeId).is("done_at", null),
    supabase.from("plans").select("starts_on").eq("scope_id", scopeId).maybeSingle(),
    supabase.from("recipes").select("key").eq("scope_id", scopeId),
    supabase.from("guide_pages").select("title").eq("scope_id", scopeId),
    count("meal_slots"),
    count("prep_tasks"),
    count("grocery_items"),
  ]);
  return {
    habits: habits.data ?? [],
    goals: goals.data ?? [],
    openTodoTitles: (todos.data ?? []).map((t) => t.title),
    startsOn: plan.data?.starts_on ?? null,
    recipeKeys: (recipes.data ?? []).map((r) => r.key),
    guideTitles: (guide.data ?? []).map((g) => g.title),
    counts: { meals: meals.count ?? 0, prep: prep.count ?? 0, groceries: groceries.count ?? 0 },
  };
}

// For a space: its members. For a personal plan: just you.
export async function loadMembers(supabase: SupabaseClient, userId: string, groupId: string | null): Promise<Member[]> {
  if (!groupId) {
    const { data } = await supabase.from("profiles").select("id, username").eq("id", userId).single();
    return data ? [data] : [];
  }
  const { data } = await supabase
    .from("group_members")
    .select("user_id, profiles(username)")
    .eq("group_id", groupId);
  return (data ?? []).map((m) => {
    const p = Array.isArray(m.profiles) ? m.profiles[0] : m.profiles;
    return { id: m.user_id as string, username: (p?.username as string | null) ?? null };
  });
}
