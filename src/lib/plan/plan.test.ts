import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { extractJson, parsePlanText } from "./parse";
import { computePreview, toDbPlan, unknownUsernames, type CurrentState } from "./preview";

const base = { format: "daybook.plan/v1", name: "Test plan" };
const parse = (obj: object) => parsePlanText(JSON.stringify({ ...base, ...obj }));
const empty: CurrentState = {
  habits: [],
  goals: [],
  openTodoTitles: [],
  startsOn: null,
  recipeKeys: [],
  guideTitles: [],
  counts: { meals: 0, prep: 0, groceries: 0 },
};

describe("plan files in the repo", () => {
  const files = ["plans/examples/starter-plan.json", "plans/examples/sample-household-week.json"];
  it.each(files)("%s is a valid plan", (file) => {
    const r = parsePlanText(readFileSync(file, "utf8"));
    expect(r.ok ? [] : r.errors).toEqual([]);
  });

  it("every JSON example in docs/plan-format.md parses as JSON", () => {
    const blocks = [...readFileSync("docs/plan-format.md", "utf8").matchAll(/```json\n([\s\S]*?)```/g)];
    expect(blocks.length).toBeGreaterThan(5);
    for (const [, body] of blocks) expect(() => JSON.parse(body)).not.toThrow();
  });
});

describe("extractJson", () => {
  it("pulls JSON out of a fenced Claude reply", () => {
    expect(extractJson('Here you go:\n```json\n{"a": 1}\n```\nEnjoy!')).toBe('{"a": 1}');
  });
  it("pulls JSON out of surrounding prose", () => {
    expect(extractJson('Sure! {"a": {"b": 2}} Hope that helps')).toBe('{"a": {"b": 2}}');
  });
});

describe("parsePlanText", () => {
  it("accepts a minimal plan", () => {
    expect(parse({}).ok).toBe(true);
  });

  it("rejects the wrong format string", () => {
    const r = parsePlanText(JSON.stringify({ ...base, format: "v2" }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]).toContain("format");
  });

  it("reports invalid JSON plainly", () => {
    const r = parsePlanText("{ not json");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]).toMatch(/isn't valid JSON/);
  });

  it("names the habit in errors", () => {
    const r = parse({ habits: [{ key: "gym", name: "Gym", time: "7:45am" }] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]).toBe('habits › "gym" › time: use 24-hour time, e.g. "07:45"');
  });

  it("says when a required field is missing", () => {
    const r = parse({ habits: [{ key: "gym" }] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]).toBe('habits › "gym" › name: is missing');
  });

  it("explains bad schedules", () => {
    const r = parse({ habits: [{ key: "gym", name: "Gym", schedule: "weekdays" }] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]).toContain('use "daily"');
  });

  it("catches duplicate habit keys", () => {
    const r = parse({ habits: [{ key: "gym", name: "A" }, { key: "gym", name: "B" }] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]).toContain('"gym" is used twice');
  });

  it("keeps unknown fields in extra and defaults the schedule", () => {
    const r = parse({ habits: [{ key: "swim", name: "Swim", swimDrill: "kick sets" }] });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.plan.habits![0].extra).toEqual({ swimDrill: "kick sets" });
      expect(r.plan.habits![0].schedule).toBe("daily");
    }
  });

  it("accepts numeric grocery quantities", () => {
    const r = parse({ groceries: [{ name: "Bananas", qty: 6 }] });
    expect(r.ok && r.plan.groceries![0].qty).toBe("6");
  });
});

describe("computePreview", () => {
  const current: CurrentState = {
    ...empty,
    habits: [
      { key: "gym", name: "Gym", schedule: "daily", time_of_day: "07:45:00", minimum: null, protected: false, completion: "each", measure: { type: "check" }, day_notes: {}, from_week: null, notes: null, archived_at: null },
      { key: "read", name: "Read", schedule: "daily", time_of_day: null, minimum: null, protected: false, completion: "each", measure: { type: "check" }, day_notes: {}, from_week: null, notes: null, archived_at: null },
      { key: "old", name: "Old habit", schedule: "daily", time_of_day: null, minimum: null, protected: false, completion: "each", measure: { type: "check" }, day_notes: {}, from_week: null, notes: null, archived_at: "2026-09-01" },
    ],
  };

  it("sorts habits into added, changed, unchanged, archived and restored", () => {
    const r = parse({
      habits: [
        { key: "gym", name: "Gym", time: "07:45" },
        { key: "water", name: "Water" },
        { key: "old", name: "Old habit", time: "06:00" },
      ],
    });
    if (!r.ok) throw new Error(r.errors.join());
    const p = computePreview(r.plan, current, false);
    expect(p.habits).toEqual({
      added: ["Water"],
      changed: [{ name: "Old habit", fields: ["time"] }],
      archived: ["Read"],
      restored: ["Old habit"],
      unchanged: 1,
    });
  });

  it("keeps notes the file leaves out, and clears them with an empty string", () => {
    const withNotes = { ...current, habits: current.habits.map((h) => ({ ...h, notes: h.key === "gym" ? "Written in the app" : null })) };
    const left = parse({ habits: [{ key: "gym", name: "Gym", time: "07:45" }, { key: "read", name: "Read" }] });
    const cleared = parse({ habits: [{ key: "gym", name: "Gym", time: "07:45", notes: "" }, { key: "read", name: "Read" }] });
    if (!left.ok || !cleared.ok) throw new Error();
    expect(computePreview(left.plan, withNotes, false).habits?.changed).toEqual([]);
    expect(computePreview(cleared.plan, withNotes, false).habits?.changed).toEqual([{ name: "Gym", fields: ["notes"] }]);
  });

  it("notices day notes and start weeks", () => {
    const r = parse({ habits: [{ key: "gym", name: "Gym", time: "07:45", dayNotes: { mon: "Upper push" }, fromWeek: 2 }, { key: "read", name: "Read" }] });
    if (!r.ok) throw new Error(r.errors.join());
    const p = computePreview(r.plan, current, false);
    expect(p.habits?.changed).toEqual([{ name: "Gym", fields: ["day notes", "start week"] }]);
    expect(p.warnings.join(" ")).toMatch(/fromWeek/);
  });

  it("previews goals and skips to-dos that are already open", () => {
    const state = { ...current, goals: [{ key: "run-5k", done_at: null }], openTodoTitles: ["Buy a scale"] };
    const r = parse({
      goals: [{ key: "run-5k", title: "Run 5k", done: true }, { key: "lose-6kg", title: "Lose 6 kg", by: "2027-02-20", habits: ["gym", "swim"] }],
      todos: [{ title: "Buy a scale" }, { title: "Book a health check", goal: "lose-6kg" }, { title: "Join a club", goal: "nope" }],
    });
    if (!r.ok) throw new Error(r.errors.join());
    const p = computePreview(r.plan, state, false);
    expect(p.goals).toEqual({ added: ["Lose 6 kg"], updated: ["Run 5k"], achieved: ["Run 5k"], reopened: [] });
    expect(p.todos).toEqual({ added: ["Book a health check", "Join a club"], alreadyOpen: 1 });
    expect(p.warnings.join(" ")).toMatch(/habits that don't exist here: swim/);
    expect(p.warnings.join(" ")).toMatch(/goals that don't exist here: nope/);
  });

  it("treats a re-import of the same plan as no change", () => {
    const r = parse({ habits: [{ key: "gym", name: "Gym", time: "07:45" }, { key: "read", name: "Read" }] });
    if (!r.ok) throw new Error();
    const p = computePreview(r.plan, current, false);
    expect(p.habits).toMatchObject({ added: [], changed: [], archived: [], unchanged: 2 });
  });

  it("warns about missing recipes and very low calorie targets", () => {
    const r = parse({ targets: { kcal: 1000 }, meals: { days: { mon: [{ slot: "dinner", title: "Dal", recipe: "dal" }] } } });
    if (!r.ok) throw new Error();
    const p = computePreview(r.plan, empty, true);
    expect(p.warnings.join(" ")).toMatch(/recipes that don't exist yet: dal/);
    expect(p.warnings.join(" ")).toMatch(/1000 kcal/);
    expect(p.meals).toEqual({ before: 0, after: 1 });
  });
});

describe("new plan fields", () => {
  it("accepts meal kcal and protein, and rejects bad day notes", () => {
    expect(parse({ meals: { days: { mon: [{ slot: "lunch", title: "Dal", kcal: 450, proteinG: 22.5 }] } } }).ok).toBe(true);
    const r = parse({ habits: [{ key: "gym", name: "Gym", dayNotes: { monday: "Push" } }] });
    expect(r.ok).toBe(false);
  });

  it("rejects the same to-do twice in one file", () => {
    const r = parse({ todos: [{ title: "Buy a scale" }, { title: "Buy a scale" }] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]).toMatch(/used twice/);
  });
});

describe("usernames", () => {
  const members = [{ id: "u1", username: "kak" }, { id: "u2", username: "priya" }];
  const r = parse({
    habits: [{ key: "gym", name: "Gym", participants: ["@kak", "ghost"] }],
    meals: { days: { mon: [{ slot: "dinner", title: "Dal", for: ["Priya"] }] } },
  });
  if (!r.ok) throw new Error();

  it("finds names that aren't members", () => {
    expect(unknownUsernames(r.plan, members)).toEqual(["ghost"]);
  });

  it("resolves names to ids for a space and drops them for a personal plan", () => {
    const space = toDbPlan(r.plan, members, true);
    expect(space.habits![0]).toMatchObject({ participantIds: ["u1"] });
    expect(space.meals!.days.mon![0]).toMatchObject({ forUserIds: ["u2"] });
    const mine = toDbPlan(r.plan, members, false);
    expect(mine.habits![0]).not.toHaveProperty("participantIds");
    expect(mine.meals!.days.mon![0]).not.toHaveProperty("forUserIds");
  });
});
