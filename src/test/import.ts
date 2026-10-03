import type { SupabaseClient } from "@supabase/supabase-js";
import { parsePlanText } from "@/lib/plan/parse";
import { computePreview, summarize, toDbPlan } from "@/lib/plan/preview";
import { loadCurrentState, loadMembers } from "@/lib/plan/server";

// Same steps as the Import screen's "apply".
export async function importText(as: { client: SupabaseClient; id: string }, text: string, groupId: string | null) {
  const parsed = parsePlanText(text);
  if (!parsed.ok) throw new Error(parsed.errors.join("; "));
  const [current, members] = await Promise.all([
    loadCurrentState(as.client, groupId ?? as.id),
    loadMembers(as.client, as.id, groupId),
  ]);
  const preview = computePreview(parsed.plan, current, Boolean(groupId));
  const { error } = await as.client.rpc("apply_plan", {
    p_group: groupId,
    p_plan: toDbPlan(parsed.plan, members, Boolean(groupId)),
    p_raw: parsed.raw,
    p_summary: summarize(preview),
  });
  return { preview, error };
}
