import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadProfile, todayFor } from "../checkins";
import { addDays, weekdayOf } from "../dates";
import { exportPlan } from "../plan/export";
import { parsePlanText } from "../plan/parse";
import { WEEKDAYS } from "../plan/schema";
import { loadDestinations, type Destination } from "../plan/server";
import { AiError, aiProvider, generatePlanJson } from "./provider";
import { buildPrompt, checkForm, checkPlan, SAFETY_RULES, type GenerateForm } from "./request";

export const dailyLimit = () => Number(process.env.AI_DAILY_LIMIT) || 5;

// Everyone whose name might turn up in free text: you and the people in your spaces.
async function knownNames(supabase: SupabaseClient): Promise<string[]> {
  const { data } = await supabase.from("profiles").select("display_name, username");
  return (data ?? []).flatMap((p) => [p.display_name, p.username]).filter((n): n is string => Boolean(n));
}

// The fixed part of every request: the format doc and the safety rules.
// next.config.ts traces the doc into the server build.
export async function systemInstruction() {
  const spec = await readFile(path.join(process.cwd(), "docs/plan-format.md"), "utf8");
  return `You write plans for Daybook, a habit and meal-prep app.\n\n${spec.trim()}\n\n${SAFETY_RULES}`;
}

export type BuiltRequest = { destination: Destination; prompt: string; warnings: string[]; currentHabits: Record<string, unknown>[] };

const scopeOf = (d: Destination, userId: string) => (d.isSpace ? { groupId: d.id } : { userId });

// The exact request for a form, as shown on the review screen and as sent.
export async function buildRequest(supabase: SupabaseClient, userId: string, form: GenerateForm): Promise<BuiltRequest> {
  const [destinations, names, profile] = await Promise.all([loadDestinations(supabase), knownNames(supabase), loadProfile(supabase, userId)]);
  const destination = destinations.find((d) => d.id === form.destination);
  if (!destination) throw new AiError("Pick where the plan goes.");
  const today = todayFor(profile);
  // Plans start on a Monday: today if it is one, otherwise the next.
  const startsOn = addDays(today, (7 - WEEKDAYS.indexOf(weekdayOf(today))) % 7);
  const keep = form.keepHabits && form.sections.includes("habits");
  const current = keep ? await exportPlan(supabase, scopeOf(destination, userId), ["habits"]) : null;
  const currentHabits = (current?.habits ?? []) as Record<string, unknown>[];
  return {
    destination,
    prompt: buildPrompt(form, {
      startsOn,
      isSpace: destination.isSpace,
      names,
      existingHabits: currentHabits.map((h) => String(h.name)),
    }),
    warnings: checkForm(form),
    currentHabits,
  };
}

export async function usedToday(supabase: SupabaseClient, userId: string) {
  const since = new Date(Date.now() - 24 * 3_600_000).toISOString();
  const { count, error } = await supabase
    .from("ai_requests")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .gte("created_at", since);
  if (error) throw new AiError("Plan generation isn't set up yet (database migration 0005 hasn't been applied).");
  return count ?? 0;
}

export type Generated =
  | { ok: true; planText: string; warnings: string[]; destination: Destination }
  | { ok: false; error: string; planText?: string; errors?: string[]; destination?: Destination };

// Checks the cap, sends the request, and checks what comes back. The result
// still goes through the normal import preview before anything is saved.
export async function generate(
  supabase: SupabaseClient,
  userId: string,
  form: GenerateForm,
  generator: typeof generatePlanJson = generatePlanJson,
): Promise<Generated> {
  try {
    const { destination, prompt, warnings, currentHabits } = await buildRequest(supabase, userId, form);
    if ((await usedToday(supabase, userId)) >= dailyLimit()) {
      return { ok: false, error: `You've generated ${dailyLimit()} plans in the last 24 hours, the daily limit. Try again tomorrow, or use "Copy request for Claude".` };
    }
    const { data: row, error } = await supabase
      .from("ai_requests")
      .insert({ user_id: userId, model: aiProvider.model })
      .select("id")
      .single();
    if (error) throw new AiError("Couldn't record the request. Try again.");

    let result;
    try {
      result = await generator(await systemInstruction(), prompt);
    } catch (e) {
      await supabase.from("ai_requests").update({ ok: false }).eq("id", row.id);
      throw e;
    }
    await supabase
      .from("ai_requests")
      .update({ ok: true, input_tokens: result.inputTokens, output_tokens: result.outputTokens })
      .eq("id", row.id);

    let text = result.json;
    // Keeping current habits: put them back in front, so the import doesn't archive them.
    if (currentHabits.length) {
      try {
        const raw = JSON.parse(text);
        if (Array.isArray(raw.habits)) {
          const kept = new Set(currentHabits.map((h) => h.key));
          raw.habits = [...currentHabits, ...raw.habits.filter((h: { key?: unknown }) => !kept.has(h.key))];
          text = JSON.stringify(raw);
        }
      } catch {
        // Not JSON: the checks below say so.
      }
    }

    const parsed = parsePlanText(text);
    if (!parsed.ok) {
      return { ok: false, error: "The generated plan didn't pass the checks.", errors: parsed.errors, planText: text, destination };
    }
    return {
      ok: true,
      planText: JSON.stringify(parsed.raw, null, 2),
      warnings: [...warnings, ...checkPlan(parsed.plan, form)],
      destination,
    };
  } catch (e) {
    if (e instanceof AiError) return { ok: false, error: e.message };
    throw e;
  }
}
