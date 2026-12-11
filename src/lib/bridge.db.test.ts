// The Claude bridge and data export against the real Supabase project.
//   npm run test:db
// Deletes its throwaway users, and so all their data, afterwards.
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestUser, dbTestsEnabled, deleteTestUsers, type TestUser } from "@/test/db";
import { importText } from "@/test/import";
import { claudeInstructions, myWeekForClaude } from "./bridge";
import { loadProfile, todayFor } from "./checkins";
import { exportMyData } from "./export-data";
import { exportPlan } from "./plan/export";

const read = (f: string) => readFileSync(f, "utf8");

describe.skipIf(!dbTestsEnabled)("Claude bridge and export", () => {
  let me: TestUser;
  let mate: TestUser;
  let spaceId: string;

  beforeAll(async () => {
    me = await createTestUser("Me (test)");
    mate = await createTestUser("Housemate (test)");
    const { data: id } = await me.client.rpc("create_group", { p_name: "Test home" });
    spaceId = id;
    const { data: space } = await me.client.from("groups").select("invite_code").eq("id", spaceId).single();
    await mate.client.rpc("join_group", { p_code: space!.invite_code });

    for (const [text, group] of [
      [read("plans/examples/starter-plan.json"), null],
      [read("plans/examples/sample-household-week.json").replaceAll("dev_me", me.username), spaceId],
      [JSON.stringify({ format: "daybook.plan/v1", name: "House habits", habits: [
        { key: "evening-walk", name: "Evening walk together", participants: [me.username, mate.username] },
      ] }), spaceId],
    ] as const) {
      const { error } = await importText(me, text, group);
      if (error) throw error;
    }
  });
  afterAll(() => deleteTestUsers([me, mate]));

  it("exports a private plan that re-imports as no change", async () => {
    const plan = await exportPlan(me.client, { userId: me.id });
    const { preview, error } = await importText(me, JSON.stringify(plan), null);
    expect(error).toBeNull();
    expect(preview.habits).toMatchObject({ added: [], changed: [], archived: [], unchanged: 5 });
    expect(preview.recipes?.added ?? []).toEqual([]);
    expect(preview.guide?.added ?? []).toEqual([]);
    expect(preview.meals?.before).toBe(preview.meals?.after);
    expect(preview.warnings).toEqual([]);
  });

  it("exports a shared plan with usernames that re-imports as no change", async () => {
    const plan = await exportPlan(mate.client, { groupId: spaceId });
    expect(plan?.habits).toEqual([expect.objectContaining({ key: "evening-walk", participants: expect.arrayContaining([me.username, mate.username]) })]);
    const { preview } = await importText(mate, JSON.stringify(plan), spaceId);
    expect(preview.habits).toMatchObject({ added: [], changed: [], archived: [], unchanged: 1 });
    expect(preview.meals).toEqual({ before: 17, after: 17 });
    const { data: lunch } = await me.client.from("meal_slots").select("for_users").eq("scope_id", spaceId).eq("slot", "lunch").limit(1).single();
    expect(lunch?.for_users).toEqual([me.id]);
  });

  it("builds Claude instructions with the format and who's who", async () => {
    const text = await claudeInstructions(me.client, me.id);
    expect(text).toContain("daybook.plan/v1");
    expect(text).toContain(`My username is \`${me.username}\``);
    expect(text).toContain(`\`${mate.username}\``);
  });

  it("copies my week with streaks, notes and the current plans", async () => {
    const today = todayFor(await loadProfile(me.client, me.id));
    const { data: walk } = await me.client.from("habits").select("id").eq("key", "evening-walk").single();
    await me.client.from("habit_logs").insert({ habit_id: walk!.id, user_id: me.id, date: today, status: "done", note: "Lovely sunset" });
    await me.client.from("day_logs").insert({ user_id: me.id, date: today, energy: 7, sleep_hours: 6.5 });

    const text = await myWeekForClaude(me.client, me.id);
    expect(text).toMatch(/\*\*Evening walk together\*\* \(`evening-walk`\).*streak 1 days/);
    expect(text).toContain("Lovely sunset");
    expect(text).toContain("energy 7/10, slept 6.5 h");
    expect(text).toContain("## Current Private plan");
    expect(text).toContain("## Current Test home plan (shared)");
    expect(text).not.toContain('"groceries"');
  });

  it("exports only my own ticks, never a housemate's", async () => {
    const { data: walk } = await mate.client.from("habits").select("id").eq("key", "evening-walk").single();
    const today = todayFor(await loadProfile(mate.client, mate.id));
    await mate.client.from("habit_logs").insert({ habit_id: walk!.id, user_id: mate.id, date: today, status: "scaled", note: "Mate's note" });

    const data = await exportMyData(me.client, me.id);
    expect(data.profile?.username).toBe(me.username);
    expect(data.plans.map((p) => p.space)).toEqual([null, "Test home"]);
    expect(data.habitLogs).toEqual([expect.objectContaining({ habit: "evening-walk", space: "Test home", status: "done" })]);
    expect(JSON.stringify(data)).not.toContain("Mate's note");
    expect(data.spaces[0].members).toEqual(expect.arrayContaining([me.username, mate.username]));
  });
});
