import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { parsePlanText } from "./parse";
import { computePreview, summarize, toDbPlan, unknownUsernames, type Member, type Preview } from "./preview";
import type { Plan } from "./schema";
import { loadCurrentState, loadDestinations, loadMembers, type Destination } from "./server";

// The import checks, shared by the Import screen and the Claude connector
// (src/lib/mcp). Applying always re-runs them: nothing from a preview is trusted.

export type CheckedImport =
  | { ok: false; errors: string[] }
  | { ok: true; plan: Plan; raw: unknown; destination: Destination; members: Member[]; preview: Preview };

export async function checkImport(
  supabase: SupabaseClient,
  userId: string,
  destinationId: string,
  text: string,
): Promise<CheckedImport> {
  const destination = (await loadDestinations(supabase)).find((d) => d.id === destinationId);
  if (!destination) return { ok: false, errors: ["Pick where this plan should go."] };

  const parsed = parsePlanText(text);
  if (!parsed.ok) return parsed;

  const groupId = destination.isSpace ? destination.id : null;
  const [current, members] = await Promise.all([
    loadCurrentState(supabase, groupId ?? userId),
    loadMembers(supabase, userId, groupId),
  ]);
  if (destination.isSpace) {
    const unknown = unknownUsernames(parsed.plan, members);
    if (unknown.length) {
      return { ok: false, errors: [`Not members of this space: ${unknown.join(", ")}. Use their usernames.`] };
    }
  }
  const preview = computePreview(parsed.plan, current, destination.isSpace);
  return { ok: true, plan: parsed.plan, raw: parsed.raw, destination, members, preview };
}

// One database transaction (apply_plan), recorded in import history.
export async function applyImport(
  supabase: SupabaseClient,
  checked: Extract<CheckedImport, { ok: true }>,
): Promise<{ error: string | null }> {
  const { plan, raw, destination, members, preview } = checked;
  const { error } = await supabase.rpc("apply_plan", {
    p_group: destination.isSpace ? destination.id : null,
    p_plan: toDbPlan(plan, members, destination.isSpace),
    p_raw: raw,
    p_summary: summarize(preview),
  });
  return { error: error ? `Couldn't apply the plan: ${error.message}` : null };
}
