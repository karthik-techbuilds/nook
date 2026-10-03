import { afterEach, describe, expect, it, vi } from "vitest";
import { planSchema } from "../plan/schema";
import { AiError, generatePlanJson } from "./provider";
import { buildPrompt, checkForm, checkPlan, readForm, scrub, type GenerateForm } from "./request";

const fd = (fields: Record<string, string | string[]>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) for (const x of [v].flat()) f.append(k, x);
  return f;
};
const base = {
  destination: "me",
  goal: "lose",
  weeks: "4",
  people: "2",
  sections: ["habits", "meals"],
  ageRange: "25–34",
  sex: "male",
  heightCm: "175",
  weightKg: "82",
  targetWeightKg: "79",
  activity: "light",
  exerciseDays: "4",
  diets: ["vegetarian", "no onion or garlic"],
  dietNotes: "",
  equipment: "Instant Pot, gym",
  injuries: "",
  notes: "",
};
const form = (over: Record<string, string | string[]> = {}) => {
  const r = readForm(fd({ ...base, ...over }));
  if (!r.success) throw new Error(r.error.issues.map((i) => i.message).join("; "));
  return r.data;
};

describe("the generate form", () => {
  it("reads checkbox groups and blank optionals", () => {
    const f = form({ targetWeightKg: "" });
    expect(f.diets).toEqual(["vegetarian", "no onion or garlic"]);
    expect(f.sections).toEqual(["habits", "meals"]);
    expect(f.targetWeightKg).toBeUndefined();
    expect(f.weightKg).toBe(82);
  });

  it("explains bad input in plain words", () => {
    const r = readForm(fd({ ...base, heightCm: "90", sections: [], targetWeightKg: "90" }));
    expect(r.success).toBe(false);
    expect(r.error!.issues.map((i) => i.message)).toEqual(
      expect.arrayContaining(["Height: at least 120", "Pick at least one thing to plan", "Target weight should be below your weight to lose weight"]),
    );
  });
});

describe("scrub", () => {
  it("removes emails, phone numbers and known names", () => {
    const names = ["Priya Sharma", "dev_me", "Kak"];
    expect(scrub("Cook with Priya, ask @dev_me or kak. priya@x.com, +91 98765 43210", names)).toBe(
      "Cook with [name], ask [name] or [name]. [email], [phone]",
    );
  });
  it("keeps numbers that aren't phone numbers and words that contain a name", () => {
    expect(scrub("2 eggs, 3x a week, 1500-1800 kcal from 2026-10-05, kakadu plum", ["kak"])).toBe(
      "2 eggs, 3x a week, 1500-1800 kcal from 2026-10-05, kakadu plum",
    );
  });
  it("doesn't treat ordinary words in a display name as names", () => {
    expect(scrub("Help me cook for the family", ["Me (test)", "The Cook"])).toBe("Help me cook for the family");
    expect(scrub("Lunch with Me (test)", ["Me (test)"])).toBe("Lunch with [name]");
  });
});

describe("buildPrompt", () => {
  it("sends only form answers, scrubbed", () => {
    const prompt = buildPrompt(form({ notes: "Lunch with Priya at the canteen, call 9876543210" }), {
      startsOn: "2026-10-05",
      isSpace: false,
      names: ["Priya"],
    });
    expect(prompt).toContain("Make a 4-week plan starting 2026-10-05");
    expect(prompt).toContain("- Target weight: 79 kg (-0.75 kg a week as asked)");
    expect(prompt).toContain("- Diet: vegetarian, no onion or garlic");
    expect(prompt).toContain("Meals are cooked for 2 people.");
    expect(prompt).toContain("Other notes: Lunch with [name] at the canteen, call [phone]");
    expect(prompt).not.toMatch(/Priya|9876543210|Injuries/);
  });
});

describe("keeping current habits", () => {
  it("lists them (scrubbed) only when habits are being planned", () => {
    const opts = { startsOn: "2026-10-05", isSpace: false, names: ["Priya"], existingHabits: ["Gym or swim", "Call Priya"] };
    expect(buildPrompt(form(), opts)).toContain("add only new ones that fit around them. Current habits: Gym or swim; Call [name].");
    expect(buildPrompt(form({ sections: ["meals"] }), opts)).not.toContain("Current habits");
  });
});

describe("safety checks", () => {
  it("warns before sending when the asked pace is over 1% a week", () => {
    expect(checkForm(form({ targetWeightKg: "70", weeks: "4" }))[0]).toMatch(/3\.0 kg a week, more than 1%/);
    expect(checkForm(form())).toEqual([]); // 0.75 kg a week at 82 kg is under 1%
  });

  const plan = (extra: object) => planSchema.parse({ format: "daybook.plan/v1", name: "Test", habits: [{ key: "walk", name: "Walk" }], meals: { days: {} }, ...extra });
  it("warns about low calories, fast loss and an ignored injury", () => {
    const f: GenerateForm = form({ injuries: "sore left knee" });
    const warnings = checkPlan(plan({ targets: { kcal: 1000, weeklyChangeKg: -1.5 } }), f);
    expect(warnings).toEqual([
      expect.stringMatching(/1000 kcal a day, below 1200/),
      expect.stringMatching(/1\.5 kg a week/),
      expect.stringMatching(/safety notes don't mention: sore left knee/),
    ]);
  });
  it("checks each injury against the safety notes, ignoring vague words", () => {
    const f = form({ injuries: "sore left knee, thyroid and lower back pain" });
    const p = plan({ guide: [{ title: "Safety notes", body: "Knees: no jumping. Leftover soup is fine." }] });
    expect(checkPlan(p, f)).toEqual([expect.stringMatching(/don't mention: thyroid, lower back pain\./)]);
  });
  it("is quiet for a sensible plan that handles the injury", () => {
    const f = form({ injuries: "sore left knee" });
    const ok = plan({ targets: { kcal: 1800, weeklyChangeKg: -0.5 }, guide: [{ title: "Safety notes", body: "No lunges for the knee." }] });
    expect(checkPlan(ok, f)).toEqual([]);
  });
  it("notices missing sections", () => {
    expect(checkPlan(planSchema.parse({ format: "daybook.plan/v1", name: "T", habits: [{ key: "a", name: "A" }] }), form())).toEqual([
      expect.stringMatching(/left out: meals/),
    ]);
  });
});

describe("generatePlanJson (Gemini)", () => {
  afterEach(() => vi.unstubAllEnvs());
  const reply = (status: number, body: object) => vi.fn(async () => new Response(JSON.stringify(body), { status }));

  it("needs a key", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    await expect(generatePlanJson("s", "p")).rejects.toThrow(/GEMINI_API_KEY/);
  });

  it("sends the key in a header with structured output, and returns the text", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    const fetcher = reply(200, {
      candidates: [{ content: { parts: [{ text: "thinking", thought: true }, { text: '{"format":' }, { text: '"daybook.plan/v1"}' }] }, finishReason: "STOP" }],
      usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 20 },
    });
    const out = await generatePlanJson("system", "prompt", fetcher as unknown as typeof fetch);
    expect(out).toEqual({ json: '{"format":"daybook.plan/v1"}', inputTokens: 10, outputTokens: 20 });
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/generativelanguage\.googleapis\.com\/v1beta\/models\/.+:generateContent$/);
    expect(url).not.toContain("test-key");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("test-key");
    const body = JSON.parse(init.body as string);
    expect(body.generationConfig.responseMimeType).toBe("application/json");
    expect(body.generationConfig.responseJsonSchema.required).toEqual(["format", "name"]);
    expect(body.systemInstruction.parts[0].text).toBe("system");
  });

  it("retries once when Gemini is overloaded", async () => {
    vi.stubEnv("GEMINI_API_KEY", "k");
    const ok = { candidates: [{ content: { parts: [{ text: "{}" }] }, finishReason: "STOP" }] };
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(new Response("{}", { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(ok), { status: 200 }));
    await expect(generatePlanJson("s", "p", fetcher)).resolves.toMatchObject({ json: "{}" });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it.each([
    [429, {}, /free quota/],
    [400, { error: { message: "API key not valid" } }, /API key not valid/],
    [500, {}, /problem \(500\)/],
    [404, {}, /isn't available. Set GEMINI_MODEL/],
    [200, { promptFeedback: { blockReason: "SAFETY" } }, /blocked/],
    [200, { candidates: [{ content: { parts: [{ text: "{" }] }, finishReason: "MAX_TOKENS" }] }, /too long/],
  ])("turns HTTP %i into a plain message", async (status, body, message) => {
    vi.stubEnv("GEMINI_API_KEY", "k");
    const err = await generatePlanJson("s", "p", reply(status, body) as unknown as typeof fetch).catch((e) => e);
    expect(err).toBeInstanceOf(AiError);
    expect(err.message).toMatch(message);
  });
});
