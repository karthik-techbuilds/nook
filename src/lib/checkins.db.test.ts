// Check-in rules against the real Supabase project, as two throwaway users.
//   npm run test:db
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminClient, createTestUser, dbTestsEnabled, deleteTestUsers, type TestUser } from "@/test/db";
import { addDays } from "./dates";
import { loadHabits, loadProfile, todayFor } from "./checkins";

describe.skipIf(!dbTestsEnabled)("check-ins against Supabase", () => {
  let me: TestUser;
  let mate: TestUser;
  let spaceId: string;
  let today: string;
  const habit: Record<string, string> = {};
  beforeAll(async () => {
    me = await createTestUser("Me (test)");
    mate = await createTestUser("Housemate (test)");
    today = todayFor(await loadProfile(me.client, me.id));

    const { data: id } = await me.client.rpc("create_group", { p_name: "Check-in test home" });
    spaceId = id;
    const { data: g } = await me.client.from("groups").select("invite_code").eq("id", spaceId).single();
    await mate.client.rpc("join_group", { p_code: g!.invite_code });

    await me.client.rpc("apply_plan", {
      p_group: null,
      p_plan: { name: "Mine", habits: [{ key: "read", name: "Read", schedule: "daily" }] },
      p_raw: {},
      p_summary: {},
    });
    await me.client.rpc("apply_plan", {
      p_group: spaceId,
      p_plan: {
        name: "House",
        habits: [
          { key: "walk", name: "Evening walk", schedule: "daily", completion: "each" },
          { key: "prep", name: "Sunday prep", schedule: "daily", completion: "any" },
        ],
      },
      p_raw: {},
      p_summary: {},
    });
    const { data } = await me.client.from("habits").select("id, key").in("key", ["read", "walk", "prep"]);
    for (const h of data ?? []) habit[h.key] = h.id;
  });
  afterAll(() => deleteTestUsers([me, mate]));

  const tick = (who: typeof me, key: string, date = today) =>
    who.client.from("habit_logs").insert({ habit_id: habit[key], user_id: who.id, date, status: "done" });

  it("ticks your own habit and keeps it private", async () => {
    expect((await tick(me, "read")).error).toBeNull();
    const { data } = await mate.client.from("habit_logs").select("id").eq("habit_id", habit.read);
    expect(data).toEqual([]);
  });

  it("refuses ticks on someone else's personal habit", async () => {
    const { error } = await tick(mate, "read");
    expect(error).not.toBeNull();
  });

  it("only lets participants tick a shared 'each' habit", async () => {
    expect((await tick(mate, "walk")).error).not.toBeNull();
    expect((await mate.client.from("habit_participants").insert({ habit_id: habit.walk, user_id: mate.id })).error).toBeNull();
    expect((await tick(mate, "walk")).error).toBeNull();
    // Members see each other's ticks on shared habits.
    const { data } = await me.client.from("habit_logs").select("user_id").eq("habit_id", habit.walk);
    expect(data?.map((l) => l.user_id)).toEqual([mate.id]);
  });

  it("counts anyone's tick on an 'any' habit for everyone", async () => {
    expect((await tick(mate, "prep")).error).toBeNull();
    const profile = await loadProfile(me.client, me.id);
    const views = await loadHabits(me.client, me.id, profile, today);
    const prep = views.find((v) => v.id === habit.prep)!;
    expect(prep).toMatchObject({ doneBy: "Housemate (test)", log: null });
    expect(prep.streak.current).toBe(1);
  });

  it("keeps energy and sleep private", async () => {
    await me.client.from("day_logs").upsert({ user_id: me.id, date: today, energy: 7, sleep_hours: 7.5 });
    const { data } = await mate.client.from("day_logs").select("energy").eq("user_id", me.id);
    expect(data).toEqual([]);
  });

  it("computes a streak from stored ticks and skips paused days", async () => {
    await tick(me, "read", addDays(today, -1));
    await me.client.from("habit_pauses").insert({ user_id: me.id, habit_id: null, starts_on: addDays(today, -3), ends_on: addDays(today, -2) });
    // Backdate the habit so the paused days fall inside its life.
    await adminClient().from("habits").update({ created_at: `${addDays(today, -10)}T12:00:00Z` }).eq("id", habit.read);
    await tick(me, "read", addDays(today, -4));

    const profile = await loadProfile(me.client, me.id);
    const read = (await loadHabits(me.client, me.id, profile, today)).find((v) => v.id === habit.read)!;
    expect(read.streak).toMatchObject({ current: 3, missedLast: false });
  });
});
