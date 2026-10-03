// Shared groceries against the real Supabase project: live updates reach
// housemates, and only housemates.
//   npm run test:db
import { readFileSync } from "node:fs";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestUser, dbTestsEnabled, deleteTestUsers, type TestUser } from "@/test/db";
import { parsePlanText } from "./plan/parse";
import { toDbPlan } from "./plan/preview";

// Resolves with the first change seen on a scope's grocery list, or null after `ms`.
function firstChange(user: TestUser, scopeId: string, ms: number) {
  return new Promise<{ channel: RealtimeChannel; ready: Promise<void>; change: Promise<Record<string, unknown> | null> }>((resolve) => {
    let onChange: (row: Record<string, unknown> | null) => void = () => {};
    const change = new Promise<Record<string, unknown> | null>((r) => (onChange = r));
    let onReady: () => void = () => {};
    const ready = new Promise<void>((r) => (onReady = r));
    const channel = user.client
      .channel(`test-${user.id}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "grocery_items", filter: `group_id=eq.${scopeId}` }, (p) =>
        onChange(p.new as Record<string, unknown>),
      )
      .subscribe((status) => status === "SUBSCRIBED" && onReady());
    ready.then(() => setTimeout(() => onChange(null), ms));
    resolve({ channel, ready, change });
  });
}

describe.skipIf(!dbTestsEnabled)("shared groceries against Supabase", () => {
  let me: TestUser;
  let mate: TestUser;
  let outsider: TestUser;
  let spaceId: string;

  beforeAll(async () => {
    [me, mate, outsider] = await Promise.all([
      createTestUser("Me (test)"),
      createTestUser("Housemate (test)"),
      createTestUser("Outsider (test)"),
    ]);
    for (const u of [me, mate, outsider]) await u.client.realtime.setAuth((await u.client.auth.getSession()).data.session!.access_token);

    const { data: id } = await me.client.rpc("create_group", { p_name: "Grocery test home" });
    spaceId = id;
    const { data: g } = await me.client.from("groups").select("invite_code").eq("id", spaceId).single();
    await mate.client.rpc("join_group", { p_code: g!.invite_code });

    const parsed = parsePlanText(readFileSync("plans/examples/sample-household-week.json", "utf8").replaceAll("dev_me", me.username));
    if (!parsed.ok) throw new Error(parsed.errors.join());
    const { error } = await me.client.rpc("apply_plan", {
      p_group: spaceId,
      p_plan: toDbPlan(parsed.plan, [{ id: me.id, username: me.username }], true),
      p_raw: {},
      p_summary: {},
    });
    if (error) throw error;
  }, 60_000);

  afterAll(async () => {
    for (const u of [me, mate, outsider]) await u?.client.removeAllChannels();
    await deleteTestUsers([me, mate, outsider]);
  });

  it("sends a tick to housemates live, but not to outsiders", async () => {
    const mateSub = await firstChange(mate, spaceId, 10_000);
    const outsiderSub = await firstChange(outsider, spaceId, 6_000);
    await Promise.all([mateSub.ready, outsiderSub.ready]);
    // SUBSCRIBED arrives a moment before the server starts sending row changes,
    // so an update made straight away can be missed (seen when all suites run together).
    await new Promise((r) => setTimeout(r, 1_500));

    const { data: item } = await me.client.from("grocery_items").select("id").eq("scope_id", spaceId).eq("name", "Paneer").single();
    const { error } = await me.client
      .from("grocery_items")
      .update({ checked_by: me.id, checked_at: new Date().toISOString() })
      .eq("id", item!.id);
    expect(error).toBeNull();

    const [seen, leaked] = await Promise.all([mateSub.change, outsiderSub.change]);
    expect(seen).toMatchObject({ id: item!.id, checked_by: me.id });
    expect(leaked).toBeNull();
  }, 30_000);

  it("lets a housemate untick, and an outsider can't touch the list", async () => {
    const { data: item } = await mate.client.from("grocery_items").select("id").eq("scope_id", spaceId).eq("name", "Paneer").single();
    await mate.client.from("grocery_items").update({ checked_by: null, checked_at: null }).eq("id", item!.id);
    const { data: after } = await me.client.from("grocery_items").select("checked_by").eq("id", item!.id).single();
    expect(after?.checked_by).toBeNull();

    const { data: hijack } = await outsider.client
      .from("grocery_items")
      .update({ checked_by: outsider.id })
      .eq("scope_id", spaceId)
      .select("id");
    expect(hijack).toEqual([]);
  });
});
