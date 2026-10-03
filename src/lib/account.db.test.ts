// "Delete my account" against the real Supabase project, with throwaway users.
//   npm run test:db
// Needs migration 0006 (delete_my_account); skips itself until it's applied.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminClient, createTestUser, dbTestsEnabled, deleteTestUsers, type TestUser } from "@/test/db";

describe.skipIf(!dbTestsEnabled)("deleting an account", () => {
  let leaver: TestUser;
  let mate: TestUser;
  let spaceId: string;
  let migrated = false;

  beforeAll(async () => {
    [leaver, mate] = await Promise.all([createTestUser("Leaver (test)"), createTestUser("Housemate (test)")]);
    const { data: id } = await leaver.client.rpc("create_group", { p_name: "Shared home" });
    spaceId = id;
    const { data: g } = await leaver.client.from("groups").select("invite_code").eq("id", spaceId).single();
    await mate.client.rpc("join_group", { p_code: g!.invite_code });
    await leaver.client.rpc("create_group", { p_name: "Just mine" });

    const plan = (name: string) => ({ format: "daybook.plan/v1", name, habits: [{ key: "walk", name: "Walk", schedule: "daily" }] });
    await leaver.client.rpc("apply_plan", { p_group: null, p_plan: plan("Private"), p_raw: {}, p_summary: {} });
    await leaver.client.rpc("apply_plan", { p_group: spaceId, p_plan: plan("Shared"), p_raw: {}, p_summary: {} });
    const { data: walk } = await leaver.client.from("habits").select("id").eq("group_id", spaceId).single();
    await leaver.client.from("habit_logs").insert({ habit_id: walk!.id, user_id: leaver.id, date: "2026-10-01", status: "done" });

    // Calling it for real is the only check that it exists, and it deletes `leaver`: that's the test.
    const { error } = await leaver.client.rpc("delete_my_account");
    migrated = !error;
  });
  afterAll(() => deleteTestUsers([mate, migrated ? undefined : leaver]));

  it("removes the sign-in and everything personal", async (ctx) => {
    if (!migrated) ctx.skip();
    const admin = adminClient();
    expect((await admin.auth.admin.getUserById(leaver.id)).data.user).toBeNull();
    expect((await admin.from("habits").select("id").eq("user_id", leaver.id)).data).toEqual([]);
    expect((await admin.from("habit_logs").select("id").eq("user_id", leaver.id)).data).toEqual([]);
    expect((await admin.from("groups").select("id").eq("name", "Just mine").is("created_by", null)).data).toEqual([]);
  });

  it("leaves shared spaces with the others, who become owner", async (ctx) => {
    if (!migrated) ctx.skip();
    const { data: members } = await mate.client.from("group_members").select("user_id, role").eq("group_id", spaceId);
    expect(members).toEqual([{ user_id: mate.id, role: "owner" }]);
    const { data: habits } = await mate.client.from("habits").select("key").eq("group_id", spaceId);
    expect(habits).toEqual([{ key: "walk" }]);
  });
});
