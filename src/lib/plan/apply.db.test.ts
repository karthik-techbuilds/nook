// Runs plan imports against the real Supabase project as two throwaway users.
//   npm run test:db
// Skipped by `npm test` (no env). Deletes its users, and so all their data, afterwards.
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestUser, dbTestsEnabled, deleteTestUsers, type TestUser } from "@/test/db";
import { importText } from "@/test/import";
import { exportPlan } from "./export";

const read = (f: string) => readFileSync(f, "utf8");

describe.skipIf(!dbTestsEnabled)("apply_plan against Supabase", () => {
  let me: TestUser;
  let mate: TestUser;
  let spaceId: string;
  beforeAll(async () => {
    me = await createTestUser("Me (test)");
    mate = await createTestUser("Housemate (test)");
  });
  afterAll(() => deleteTestUsers([me, mate]));

  it("imports the personal plan", async () => {
    const { preview, error } = await importText(me, read("plans/examples/starter-plan.json"), null);
    expect(error).toBeNull();
    expect(preview.habits?.added).toHaveLength(5);
    const { data: habits } = await me.client.from("habits").select("key").eq("scope_id", me.id);
    expect(habits).toHaveLength(5);
    const { data: plan } = await me.client.from("plans").select("starts_on, targets").eq("scope_id", me.id).single();
    expect(plan).toMatchObject({ starts_on: "2026-10-05", targets: { waterL: 3 } });
  });

  it("shows a re-import of the same plan as no change", async () => {
    const { preview } = await importText(me, read("plans/examples/starter-plan.json"), null);
    expect(preview.habits).toMatchObject({ added: [], changed: [], archived: [], unchanged: 5 });
  });

  it("archives a dropped habit and restores it when it returns", async () => {
    const plan = JSON.parse(read("plans/examples/starter-plan.json"));
    plan.habits = plan.habits.filter((h: { key: string }) => h.key !== "bag-packed");
    const dropped = await importText(me, JSON.stringify(plan), null);
    expect(dropped.preview.habits?.archived).toEqual(["Bag packed for tomorrow"]);
    const { data: archived } = await me.client.from("habits").select("archived_at").eq("key", "bag-packed").single();
    expect(archived?.archived_at).not.toBeNull();

    const back = await importText(me, read("plans/examples/starter-plan.json"), null);
    expect(back.preview.habits?.restored).toEqual(["Bag packed for tomorrow"]);
  });

  it("keeps personal plans private from housemates", async () => {
    const { data } = await mate.client.from("habits").select("id").eq("scope_id", me.id);
    expect(data).toEqual([]);
  });

  it("refuses imports into a space you're not in", async () => {
    const { data: id } = await me.client.rpc("create_group", { p_name: "Test home" });
    spaceId = id;
    const { error } = await importText(mate, read("plans/examples/sample-household-week.json").replace(/"for": \["dev_me"\], /g, ""), spaceId);
    expect(error?.message).toMatch(/not a member/);
  });

  it("shares a household week with members, with per-person meals", async () => {
    const { data: space } = await me.client.from("groups").select("invite_code").eq("id", spaceId).single();
    await mate.client.rpc("join_group", { p_code: space!.invite_code });

    const sample = read("plans/examples/sample-household-week.json").replaceAll("dev_me", me.username);
    const { error, preview } = await importText(me, sample, spaceId);
    expect(error).toBeNull();
    expect(preview.meals?.after).toBe(17);

    const { data: lunch } = await mate.client.from("meal_slots").select("for_users").eq("scope_id", spaceId).eq("slot", "lunch").limit(1).single();
    expect(lunch?.for_users).toEqual([me.id]);
    const { count } = await mate.client.from("grocery_items").select("id", { count: "exact", head: true }).eq("scope_id", spaceId);
    expect(count).toBe(12);
  });

  it("lets a housemate add a shared habit with participants", async () => {
    const plan = {
      format: "daybook.plan/v1",
      name: "House habits",
      habits: [
        { key: "sunday-prep", name: "Sunday prep done", completion: "any", schedule: { days: ["sun"] } },
        { key: "evening-walk", name: "Evening walk together", participants: [me.username, mate.username] },
      ],
    };
    const { error } = await importText(mate, JSON.stringify(plan), spaceId);
    expect(error).toBeNull();
    const { data } = await me.client
      .from("habits")
      .select("key, completion, habit_participants(user_id)")
      .eq("scope_id", spaceId)
      .order("key");
    expect(data?.map((h) => [h.key, h.completion, h.habit_participants.length])).toEqual([
      ["evening-walk", "each", 2],
      ["sunday-prep", "any", 1],
    ]);
  });

  it("leaves untouched sections alone", async () => {
    // The habits-only import above didn't clear the household meals.
    const { count } = await me.client.from("meal_slots").select("id", { count: "exact", head: true }).eq("scope_id", spaceId);
    expect(count).toBe(17);
  });

  it("keeps notes written in the app when a plan leaves them out", async () => {
    await me.client.from("habits").update({ notes: "My own cue" }).eq("scope_id", me.id).eq("key", "reading");
    const plan = JSON.parse(read("plans/examples/starter-plan.json"));
    const { preview } = await importText(me, JSON.stringify(plan), null);
    expect(preview.habits?.changed).toEqual([]);
    const { data } = await me.client.from("habits").select("notes").eq("scope_id", me.id).eq("key", "reading").single();
    expect(data?.notes).toBe("My own cue");

    plan.habits.find((h: { key: string }) => h.key === "reading").notes = "";
    await importText(me, JSON.stringify(plan), null);
    const { data: cleared } = await me.client.from("habits").select("notes").eq("scope_id", me.id).eq("key", "reading").single();
    expect(cleared?.notes).toBeNull();
  });

  it("stores day notes, start weeks, meal nutrition, goals and to-dos, and exports them back unchanged", async () => {
    const plan = {
      format: "daybook.plan/v1",
      name: "Extras",
      habits: [{ key: "swim", name: "Swim", fromWeek: 6, dayNotes: { wed: "Pool, 30 min" } }],
      meals: { days: { mon: [{ slot: "lunch", title: "Dal + rice", kcal: 520, proteinG: 21.5 }] } },
      goals: [{ key: "lose-6kg", title: "Lose 6 kg", by: "2027-02-20", habits: ["swim"], notes: "Slow and steady" }],
      todos: [{ title: "Buy a scale", due: "2026-10-10", goal: "lose-6kg" }, { title: "Book a health check" }],
    };
    const first = await importText(mate, JSON.stringify(plan), null);
    expect(first.error).toBeNull();
    expect(first.preview.goals?.added).toEqual(["Lose 6 kg"]);
    expect(first.preview.todos?.added).toHaveLength(2);

    const exported = await exportPlan(mate.client, { userId: mate.id });
    expect(exported).toMatchObject({
      habits: [{ key: "swim", fromWeek: 6, dayNotes: { wed: "Pool, 30 min" } }],
      meals: { days: { mon: [{ title: "Dal + rice", kcal: 520, proteinG: 21.5 }] } },
      goals: [{ key: "lose-6kg", by: "2027-02-20", habits: ["swim"], notes: "Slow and steady" }],
      todos: [{ title: "Buy a scale", due: "2026-10-10", goal: "lose-6kg" }, { title: "Book a health check" }],
    });

    const again = await importText(mate, JSON.stringify(exported), null);
    expect(again.preview.habits).toMatchObject({ added: [], changed: [], unchanged: 1 });
    expect(again.preview.todos).toEqual({ added: [], alreadyOpen: 2 });
    const { count } = await mate.client.from("todos").select("id", { count: "exact", head: true }).eq("scope_id", mate.id);
    expect(count).toBe(2);
  });

  it("marks a goal achieved from a plan, and keeps it when the field is left out", async () => {
    const base = { format: "daybook.plan/v1", name: "Extras" };
    await importText(mate, JSON.stringify({ ...base, goals: [{ key: "lose-6kg", title: "Lose 6 kg", done: true }] }), null);
    const { data: done } = await mate.client.from("goals").select("done_at, notes").eq("key", "lose-6kg").single();
    expect(done?.done_at).not.toBeNull();
    expect(done?.notes).toBe("Slow and steady");

    await importText(mate, JSON.stringify({ ...base, goals: [{ key: "lose-6kg", title: "Lose 6 kg" }] }), null);
    const { data: still } = await mate.client.from("goals").select("done_at").eq("key", "lose-6kg").single();
    expect(still?.done_at).toBe(done?.done_at);
  });

  it("keeps goals and to-dos private, and shares a space's with its members", async () => {
    const { data: theirs } = await me.client.from("todos").select("id").eq("scope_id", mate.id);
    expect(theirs).toEqual([]);
    await me.client.from("todos").insert({ group_id: spaceId, title: "Descale the kettle", created_by: me.id });
    const { data: shared } = await mate.client.from("todos").select("title").eq("scope_id", spaceId);
    expect(shared).toEqual([{ title: "Descale the kettle" }]);
  });
});
