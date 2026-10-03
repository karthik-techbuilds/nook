"use server";

import { claudeInstructions, myWeekForClaude } from "@/lib/bridge";
import { requireUser } from "@/lib/session";

export async function getClaudeInstructions() {
  const { supabase, userId } = await requireUser();
  return claudeInstructions(supabase, userId);
}

export async function getMyWeek() {
  const { supabase, userId } = await requireUser();
  return myWeekForClaude(supabase, userId);
}
