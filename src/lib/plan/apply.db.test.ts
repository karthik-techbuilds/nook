// Runs plan imports against the real Supabase project as the two dev users.
//   npm run test:db
// Skipped by `npm test` (no env). Cleans up everything it creates.
import { readFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parsePlanText } from "./parse";
import { computePreview, summarize, toDbPlan } from "./preview";
import { loadCurrentState, loadMembers } from "./server";

const env = process.env;
const enabled = Boolean(env.SUPABASE_SECRET_KEY && env.DEV_LOGIN_PIN);
const read = (f: string) => readFileSync(f, "utf8");

async function signIn(username: string) {
  const client = createClient(env.NEXT_PUBLIC_SUPABASE_URL!, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false },
  });
  const { data, error } = await client.auth.signInWithPassword({
    email: `${username}@users.habit-tracker.app`,
    password: env.DEV_LOGIN_PIN!,
  });
  if (error) throw error;
  return { client, id: data.user.id };
}

// Same steps as the Import screen's "apply".
async function importText(as: { client: SupabaseClient; id: string }, text: string, groupId: string | null) {
  const parsed = parsePlanText(text);
  if (!parsed.ok) throw new Error(parsed.errors.join("; "));
  const [current, members] = await Promise.all([
    loadCurrentState(as.client, groupId ?? as.id),
    loadMembers(as.client, as.id, groupId),
  ]);
  const preview = computePreview(parsed.plan, current, Boolean(groupId));
  const { error } = await as.client.rpc("apply_plan", {
    p_group: groupId,
    p_plan: toDbPlan(parsed.plan, members, Boolean(groupId)),
    p_raw: parsed.raw,
    p_summary: summarize(preview),
  });
  return { preview, error };
}

describe.skipIf(!enabled)("apply_plan against Supabase", () => {
  let me: Awaited<ReturnType<typeof signIn>>;
  let mate: Awaited<ReturnType<typeof signIn>>;
  let spaceId: string;
  const admin = enabled
    ? createClient(env.NEXT_PUBLIC_SUPABASE_URL!, env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } })
    : (null as unknown as SupabaseClient);

  async function wipe() {
    const ids = [me?.id, mate?.id].filter(Boolean);
    for (const t of ["habits", "recipes", "meal_slots", "prep_tasks", "grocery_items", "guide_pages", "plans", "plan_imports"]) {
      await admin.from(t).delete().in("user_id", ids);
    }
    if (spaceId) await admin.from("groups").delete().eq("id", spaceId);
  }

  beforeAll(async () => {
    me = await signIn("dev_me");
    mate = await signIn("dev_housemate");
    await wipe();
  });
  afterAll(wipe);

  it("imports the personal plan", async () => {
    const { preview, error } = await importText(me, read("plans/my-plan.json"), null);
    expect(error).toBeNull();
    expect(preview.habits?.added).toHaveLength(11);
    const { data: habits } = await me.client.from("habits").select("key").eq("scope_id", me.id);
    expect(habits).toHaveLength(11);
    const { data: plan } = await me.client.from("plans").select("starts_on, targets").eq("scope_id", me.id).single();
    expect(plan).toMatchObject({ starts_on: "2026-10-05", targets: { kcal: 1850 } });
  });

  it("shows a re-import of the same plan as no change", async () => {
    const { preview } = await importText(me, read("plans/my-plan.json"), null);
    expect(preview.habits).toMatchObject({ added: [], changed: [], archived: [], unchanged: 11 });
  });

  it("archives a dropped habit and restores it when it returns", async () => {
    const plan = JSON.parse(read("plans/my-plan.json"));
    plan.habits = plan.habits.filter((h: { key: string }) => h.key !== "bag-packed");
    const dropped = await importText(me, JSON.stringify(plan), null);
    expect(dropped.preview.habits?.archived).toEqual(["Bag packed for tomorrow"]);
    const { data: archived } = await me.client.from("habits").select("archived_at").eq("key", "bag-packed").single();
    expect(archived?.archived_at).not.toBeNull();

    const back = await importText(me, read("plans/my-plan.json"), null);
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

    const { error, preview } = await importText(me, read("plans/examples/sample-household-week.json"), spaceId);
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
        { key: "evening-walk", name: "Evening walk together", participants: ["dev_me", "dev_housemate"] },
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
});
