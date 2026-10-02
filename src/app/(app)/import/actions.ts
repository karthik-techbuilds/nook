"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { parsePlanText } from "@/lib/plan/parse";
import { computePreview, summarize, toDbPlan, unknownUsernames, type Preview } from "@/lib/plan/preview";
import { loadCurrentState, loadDestinations, loadMembers } from "@/lib/plan/server";
import { requireUser } from "@/lib/session";

export type ImportState =
  | { status: "idle" }
  | { status: "invalid"; errors: string[] }
  | { status: "ready"; preview: Preview; planName: string; destinationLabel: string };

// One action for both buttons: "check" shows the preview, "apply" re-checks
// everything from scratch (nothing from the preview is trusted) and applies.
export async function importPlan(_: ImportState, formData: FormData): Promise<ImportState> {
  const { supabase, userId } = await requireUser();
  const destinationId = String(formData.get("destination") ?? "me");

  const destination = (await loadDestinations(supabase)).find((d) => d.id === destinationId);
  if (!destination) return { status: "invalid", errors: ["Pick where this plan should go."] };

  const parsed = parsePlanText(String(formData.get("plan") ?? ""));
  if (!parsed.ok) return { status: "invalid", errors: parsed.errors };

  const groupId = destination.isSpace ? destination.id : null;
  const [current, members] = await Promise.all([
    loadCurrentState(supabase, groupId ?? userId),
    loadMembers(supabase, userId, groupId),
  ]);
  if (destination.isSpace) {
    const unknown = unknownUsernames(parsed.plan, members);
    if (unknown.length) {
      return { status: "invalid", errors: [`Not members of this space: ${unknown.join(", ")}. Use their usernames.`] };
    }
  }
  const preview = computePreview(parsed.plan, current, destination.isSpace);

  if (formData.get("intent") !== "apply") {
    return { status: "ready", preview, planName: parsed.plan.name, destinationLabel: destination.label };
  }

  const { error } = await supabase.rpc("apply_plan", {
    p_group: groupId,
    p_plan: toDbPlan(parsed.plan, members, destination.isSpace),
    p_raw: parsed.raw,
    p_summary: summarize(preview),
  });
  if (error) return { status: "invalid", errors: [`Couldn't apply the plan: ${error.message}`] };

  revalidatePath("/", "layout");
  redirect("/import?applied=1");
}
