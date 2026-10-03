// The Claude connector's route, end to end against the real Supabase project:
// bearer tokens, every tool, and RLS between users.
//   npm run test:db
// Deletes its throwaway users, and so all their data, afterwards.
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET, POST } from "@/app/api/mcp/route";
import { createTestUser, dbTestsEnabled, deleteTestUsers, type TestUser } from "@/test/db";

const URL_ = "https://daybook.test/api/mcp";

async function tokenOf(user: TestUser) {
  const { data } = await user.client.auth.getSession();
  return data.session!.access_token;
}

async function connect(user: TestUser) {
  const token = await tokenOf(user);
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(URL_), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
      fetch: (url, init) => {
        const req = new Request(url, init);
        return req.method === "GET" ? GET(req) : POST(req);
      },
    }),
  );
  return client;
}

type Result = { content: { type: string; text?: string }[]; isError?: boolean };
async function call(client: Client, name: string, args: Record<string, unknown> = {}) {
  const result = (await client.callTool({ name, arguments: args })) as Result;
  return { text: result.content.map((c) => c.text ?? "").join("\n"), isError: Boolean(result.isError) };
}

const plan = (name: string, habits: Record<string, unknown>[]) => ({ format: "daybook.plan/v1", name, habits });

describe.skipIf(!dbTestsEnabled)("Claude connector (MCP)", () => {
  let me: TestUser;
  let stranger: TestUser;
  let spaceId: string;
  let mine: Client;
  let theirs: Client;

  beforeAll(async () => {
    me = await createTestUser("Me (test)");
    stranger = await createTestUser("Stranger (test)");
    const { data: id } = await me.client.rpc("create_group", { p_name: "Test home" });
    spaceId = id;
    [mine, theirs] = await Promise.all([connect(me), connect(stranger)]);
  });
  afterAll(async () => {
    await Promise.all([mine?.close(), theirs?.close()]);
    await deleteTestUsers([me, stranger]);
  });

  it("asks for sign-in without a valid token, pointing at the metadata", async () => {
    for (const auth of [undefined, "Bearer not-a-token"]) {
      const res = await POST(
        new Request(URL_, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...(auth ? { Authorization: auth } : {}) },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
        }),
      );
      expect(res.status).toBe(401);
      expect(res.headers.get("WWW-Authenticate")).toContain("/.well-known/oauth-protected-resource/api/mcp");
    }
  });

  it("lists the plan tools", async () => {
    const { tools } = await mine.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(
      ["get_my_week", "get_plan", "get_plan_format", "import_plan", "list_spaces", "preview_plan"],
    );
  });

  it("lists only the caller's own spaces", async () => {
    expect(JSON.parse((await call(mine, "list_spaces")).text)).toEqual([
      { id: "me", label: "Just me (private)" },
      { id: spaceId, label: "Test home (shared)" },
    ]);
    expect(JSON.parse((await call(theirs, "list_spaces")).text)).toEqual([{ id: "me", label: "Just me (private)" }]);
  });

  it("gives the format with the caller's username", async () => {
    const { text } = await call(mine, "get_plan_format");
    expect(text).toContain("daybook.plan/v1");
    expect(text).toContain(me.username);
  });

  it("previews without writing, then imports", async () => {
    const p = plan("Morning", [{ key: "walk", name: "Morning walk" }]);
    const preview = await call(mine, "preview_plan", { destination: "me", plan: p });
    expect(preview.isError).toBe(false);
    expect(preview.text).toContain("Nothing has changed yet");
    expect(preview.text).toContain("Morning walk");
    expect((await call(mine, "get_plan", { destination: "me" })).text).toContain("empty");

    const imported = await call(mine, "import_plan", { destination: "me", plan: p });
    expect(imported.isError).toBe(false);
    const exported = JSON.parse((await call(mine, "get_plan", { destination: "me", sections: ["habits"] })).text);
    expect(exported.habits).toEqual([expect.objectContaining({ key: "walk", name: "Morning walk" })]);
    const { count } = await me.client.from("plan_imports").select("id", { count: "exact", head: true });
    expect(count).toBe(1);
  });

  it("accepts a plan sent as a JSON string", async () => {
    const p = JSON.stringify(plan("House", [{ key: "dishes", name: "Dishes done", completion: "any" }]));
    expect((await call(mine, "import_plan", { destination: spaceId, plan: p })).isError).toBe(false);
  });

  it("returns plan errors in plain language and writes nothing", async () => {
    const bad = await call(mine, "import_plan", { destination: "me", plan: { format: "daybook.plan/v1", habits: [{ key: "x" }] } });
    expect(bad.isError).toBe(true);
    expect(bad.text).toContain("Nothing was imported");
  });

  it("can't read or write a space the caller isn't in", async () => {
    expect((await call(theirs, "get_plan", { destination: spaceId })).isError).toBe(true);
    const write = await call(theirs, "import_plan", { destination: spaceId, plan: plan("Intruder", [{ key: "x", name: "X" }]) });
    expect(write.isError).toBe(true);
    const exported = JSON.parse((await call(mine, "get_plan", { destination: spaceId, sections: ["habits"] })).text);
    expect(exported.habits.map((h: { key: string }) => h.key)).toEqual(["dishes"]);
  });

  it("returns the week as plain data, with no instructions in it", async () => {
    const { text } = await call(mine, "get_my_week");
    expect(text).toContain("Morning walk");
    expect(text).toMatch(/^Daybook data for /);
    expect(text).not.toMatch(/Please review|preview_plan|import_plan/);
  });
});
