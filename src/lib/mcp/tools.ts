import "server-only";
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { claudeInstructions, myWeekForClaude } from "../bridge";
import { exportPlan, type Section } from "../plan/export";
import { applyImport, checkImport } from "../plan/import";
import { loadDestinations } from "../plan/server";
import { createTokenClient } from "../supabase/token";

// The AI connector (docs/PLAN.md §6, step 8; Claude, Gemini or any MCP client): the same reads and imports
// as the Claude card on the Import screen, as MCP tools. Every tool acts as the
// signed-in user through RLS, never with the secret key.

export const INSTRUCTIONS = `Daybook is the user's app for habits, goals, to-dos and meal prep. Plans use the daybook.plan/v1 JSON format.
- Call get_plan_format before writing a plan, and list_spaces to choose where it goes ("me" or a shared space).
- Include only the sections that change. An import replaces each section it contains, and habits missing from a habits section are archived. Goals and to-dos are only ever added or updated.
- Keep existing habit keys (get_plan shows them) so streaks carry over.
- Always run preview_plan first, show the user the changes and warnings in plain words, and call import_plan only after they agree.`;

type Ctx = { http?: { authInfo?: { token: string; extra?: Record<string, unknown> } } };

// withMcpAuth has already verified the token (src/lib/mcp/auth.ts).
function asUser(ctx: Ctx) {
  const auth = ctx.http?.authInfo;
  const userId = auth?.extra?.userId;
  if (!auth || typeof userId !== "string") throw new Error("Not signed in to Daybook.");
  return { supabase: createTokenClient(auth.token), userId };
}

const text = (body: string, isError = false) => ({ content: [{ type: "text" as const, text: body }], isError });

const destination = z
  .string()
  .describe('"me" for the private plan, or a space id from list_spaces.');
const plan = z
  .union([z.record(z.string(), z.unknown()), z.string()])
  .describe("A daybook.plan/v1 plan, as a JSON object.");
const planText = (p: string | Record<string, unknown>) => (typeof p === "string" ? p : JSON.stringify(p));

const SECTIONS = ["habits", "goals", "todos", "meals", "recipes", "prep", "groceries", "guide"] as const satisfies readonly Section[];

export function registerTools(server: McpServer) {
  server.registerTool(
    "get_plan_format",
    {
      title: "Get the plan format",
      description: "The daybook.plan/v1 format and rules, plus the user's username and spaces. Read before writing a plan.",
      annotations: { readOnlyHint: true },
    },
    async (ctx) => {
      const { supabase, userId } = asUser(ctx);
      return text(await claudeInstructions(supabase, userId));
    },
  );

  server.registerTool(
    "list_spaces",
    {
      title: "List where plans can go",
      description: 'The user\'s private plan ("me") and the shared spaces they belong to, with the ids the other tools take.',
      annotations: { readOnlyHint: true },
    },
    async (ctx) => {
      const { supabase } = asUser(ctx);
      const destinations = await loadDestinations(supabase);
      return text(JSON.stringify(destinations.map(({ id, label }) => ({ id, label })), null, 2));
    },
  );

  server.registerTool(
    "get_my_week",
    {
      title: "Get my week",
      description:
        "Data for the last 7 days: plan start dates and current week, habits with streaks and misses, goals, to-dos, energy and sleep, check-in notes, and the current habits and meals of every plan. Use for a weekly review.",
      annotations: { readOnlyHint: true },
    },
    async (ctx) => {
      const { supabase, userId } = asUser(ctx);
      return text(await myWeekForClaude(supabase, userId, { connector: true }));
    },
  );

  server.registerTool(
    "get_plan",
    {
      title: "Get a plan",
      description: "A plan's current contents as daybook.plan/v1 JSON. Re-importing it unchanged changes nothing.",
      inputSchema: z.object({
        destination,
        sections: z.array(z.enum(SECTIONS)).optional().describe("Only these sections. Default: all."),
      }),
      annotations: { readOnlyHint: true },
    },
    async ({ destination: id, sections }, ctx) => {
      const { supabase, userId } = asUser(ctx);
      const target = (await loadDestinations(supabase)).find((d) => d.id === id);
      if (!target) return text('Unknown destination. Use "me" or an id from list_spaces.', true);
      const plan = await exportPlan(supabase, target.isSpace ? { groupId: target.id } : { userId }, sections);
      return text(plan ? JSON.stringify(plan, null, 2) : "This plan is empty. Nothing has been imported yet.");
    },
  );

  server.registerTool(
    "preview_plan",
    {
      title: "Preview a plan import",
      description:
        "Checks a plan and shows what importing it would change (habits added, changed or archived, goals, to-dos, meals, groceries) plus any warnings. Changes nothing.",
      inputSchema: z.object({ destination, plan }),
      annotations: { readOnlyHint: true },
    },
    async ({ destination: id, plan: p }, ctx) => {
      const { supabase, userId } = asUser(ctx);
      const checked = await checkImport(supabase, userId, id, planText(p));
      if (!checked.ok) return text(`The plan has problems. Fix them and preview again:\n- ${checked.errors.join("\n- ")}`, true);
      return text(
        `Preview of "${checked.plan.name}" into ${checked.destination.label}. Nothing has changed yet.\n\n${JSON.stringify(checked.preview, null, 2)}`,
      );
    },
  );

  server.registerTool(
    "import_plan",
    {
      title: "Import a plan",
      description:
        "Applies a plan to Daybook in one transaction and records it in import history. Run preview_plan and get the user's agreement first.",
      inputSchema: z.object({ destination, plan }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    },
    async ({ destination: id, plan: p }, ctx) => {
      const { supabase, userId } = asUser(ctx);
      const checked = await checkImport(supabase, userId, id, planText(p));
      if (!checked.ok) return text(`Nothing was imported. The plan has problems:\n- ${checked.errors.join("\n- ")}`, true);
      const { error } = await applyImport(supabase, checked);
      if (error) return text(`Nothing was imported. ${error}`, true);
      return text(
        `Imported "${checked.plan.name}" into ${checked.destination.label}. It's live in the app, and the import is listed in its history.\n\n${JSON.stringify(checked.preview, null, 2)}`,
      );
    },
  );
}
