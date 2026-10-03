"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { applyImport, checkImport } from "@/lib/plan/import";
import type { Preview } from "@/lib/plan/preview";
import { requireUser } from "@/lib/session";

export type ImportState =
  | { status: "idle" }
  | { status: "invalid"; errors: string[] }
  | { status: "ready"; preview: Preview; planName: string; destinationLabel: string };

// One action for both buttons: "check" shows the preview, "apply" re-checks
// everything from scratch (nothing from the preview is trusted) and applies.
export async function importPlan(_: ImportState, formData: FormData): Promise<ImportState> {
  const { supabase, userId } = await requireUser();
  const checked = await checkImport(
    supabase,
    userId,
    String(formData.get("destination") ?? "me"),
    String(formData.get("plan") ?? ""),
  );
  if (!checked.ok) return { status: "invalid", errors: checked.errors };

  if (formData.get("intent") !== "apply") {
    return { status: "ready", preview: checked.preview, planName: checked.plan.name, destinationLabel: checked.destination.label };
  }

  const { error } = await applyImport(supabase, checked);
  if (error) return { status: "invalid", errors: [error] };

  revalidatePath("/", "layout");
  redirect("/import?applied=1");
}
