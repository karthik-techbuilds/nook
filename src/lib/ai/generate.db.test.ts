// In-app generation against the real Supabase project, with a fake Gemini.
//   npm run test:db
// Needs migration 0005 (ai_requests); skips itself until it's applied.
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestUser, dbTestsEnabled, deleteTestUsers, type TestUser } from "@/test/db";
import { readForm } from "./request";
import { buildRequest, generate } from "./server";

const plan = readFileSync("plans/examples/starter-plan.json", "utf8");
const form = (destination = "me", keepHabits = false) => {
  const f = new FormData();
  const fields = { destination, goal: "lose", weeks: "4", people: "1", ageRange: "25–34", sex: "male", heightCm: "175", weightKg: "82", activity: "light", exerciseDays: "4", notes: "Cooking with Housemate (test)" };
  for (const [k, v] of Object.entries(fields)) f.append(k, v);
  f.append("sections", "habits");
  if (keepHabits) f.append("keepHabits", "on");
  const r = readForm(f);
  if (!r.success) throw r.error;
  return r.data;
};

describe.skipIf(!dbTestsEnabled)("plan generation", () => {
  let me: TestUser;
  let mate: TestUser;
  let migrated = false;
  beforeAll(async () => {
    me = await createTestUser("Me (test)");
    mate = await createTestUser("Housemate (test)");
    const { data: id } = await me.client.rpc("create_group", { p_name: "Test home" });
    const { data: g } = await me.client.from("groups").select("invite_code").eq("id", id).single();
    await mate.client.rpc("join_group", { p_code: g!.invite_code });
    migrated = !(await me.client.from("ai_requests").select("id").limit(1)).error;
  });
  afterAll(() => deleteTestUsers([me, mate]));

  it("builds the review without sending anything, starting next Monday", async () => {
    const built = await buildRequest(me.client, me.id, form());
    expect(built.destination.id).toBe("me");
    expect(built.prompt).toMatch(/starting \d{4}-\d{2}-\d{2} \(a Monday\)/);
    const startsOn = built.prompt.match(/starting (\S+)/)![1];
    expect(new Date(`${startsOn}T00:00:00Z`).getUTCDay()).toBe(1);
    expect(built.prompt).toContain("Cooking with [name]");
  });

  it("sends a scrubbed request and hands back a checked plan", async (ctx) => {
    if (!migrated) ctx.skip();
    const fake = vi.fn(async () => ({ json: plan, inputTokens: 100, outputTokens: 900 }));
    const result = await generate(me.client, me.id, form(), fake);
    expect(result).toMatchObject({ ok: true, destination: { id: "me" } });
    const [system, prompt] = fake.mock.calls[0] as unknown as [string, string];
    expect(system).toContain("Rules for generated plans");
    expect(prompt).toContain("Cooking with [name]");
    expect(prompt).not.toContain(me.username);
    const { data: rows } = await me.client.from("ai_requests").select("ok, input_tokens, output_tokens");
    expect(rows).toEqual([{ ok: true, input_tokens: 100, output_tokens: 900 }]);
  });

  it("returns check errors with the plan text when the reply doesn't fit the format", async (ctx) => {
    if (!migrated) ctx.skip();
    const result = await generate(me.client, me.id, form(), async () => ({ json: '{"format":"daybook.plan/v1"}', inputTokens: 1, outputTokens: 1 }));
    expect(result).toMatchObject({ ok: false, errors: ["name: is missing"], planText: '{"format":"daybook.plan/v1"}' });
  });

  it("keeps current habits in front of new ones, so nothing is archived", async (ctx) => {
    if (!migrated) ctx.skip();
    await me.client.rpc("apply_plan", {
      p_group: null,
      p_plan: { format: "daybook.plan/v1", name: "Mine", habits: [{ key: "read", name: "Read 20 min", schedule: "daily" }] },
      p_raw: {},
      p_summary: {},
    });
    const generated = JSON.stringify({ format: "daybook.plan/v1", name: "New", habits: [{ key: "read", name: "Read (dupe)" }, { key: "walk", name: "Walk" }] });
    const fake = vi.fn(async () => ({ json: generated, inputTokens: 1, outputTokens: 1 }));
    const result = await generate(me.client, me.id, form("me", true), fake);
    expect((fake.mock.calls[0] as unknown as string[])[1]).toContain("Current habits: Read 20 min.");
    expect(result.ok && JSON.parse(result.planText).habits.map((h: { name: string }) => h.name)).toEqual(["Read 20 min", "Walk"]);
  });

  it("stops at the daily limit without calling Gemini", async (ctx) => {
    if (!migrated) ctx.skip();
    vi.stubEnv("AI_DAILY_LIMIT", "3");
    const fake = vi.fn();
    const result = await generate(me.client, me.id, form(), fake);
    expect(result).toMatchObject({ ok: false, error: expect.stringMatching(/daily limit/) });
    expect(fake).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
  });

  it("refuses a space you're not in", async (ctx) => {
    if (!migrated) ctx.skip();
    const outsider = await createTestUser("Outsider (test)");
    const { data: space } = await me.client.from("groups").select("id").single();
    const result = await generate(outsider.client, outsider.id, form(space!.id), vi.fn());
    await deleteTestUsers([outsider]);
    expect(result).toMatchObject({ ok: false, error: "Pick where the plan goes." });
  });
});
