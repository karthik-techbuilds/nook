// The daybook.plan/v1 shape as JSON Schema, for the model's structured output.
// Kept to the subset Gemini accepts. It only steers the model: every result is
// still checked against the real schema (src/lib/plan/schema.ts) and previewed.

const str = { type: "string" };
const md = { type: "string", description: "Markdown" };
const int = { type: "integer" };
const strings = { type: "array", items: str };
const weekday = { type: "string", enum: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] };
const obj = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object", properties, required });

const mealSlot = obj(
  { slot: str, title: str, recipe: { ...str, description: "a recipe key" }, kcal: { type: "number" }, proteinG: { type: "number" }, notes: md },
  ["slot", "title"],
);

export const planJsonSchema = obj(
  {
    format: { type: "string", enum: ["daybook.plan/v1"] },
    name: str,
    startsOn: { type: "string", format: "date" },
    notes: md,
    targets: obj({ kcal: { type: "number" }, proteinG: { type: "number" }, waterL: { type: "number" }, weeklyChangeKg: { type: "number" } }),
    phases: {
      type: "array",
      items: obj({ name: str, weeks: { type: "array", items: int, minItems: 2, maxItems: 2 }, focus: str, notes: md }, ["name", "weeks"]),
    },
    habits: {
      type: "array",
      items: obj(
        {
          key: { type: "string", description: "lowercase-with-dashes, stable" },
          name: str,
          schedule: {
            anyOf: [
              { type: "string", enum: ["daily"] },
              obj({ days: { type: "array", items: weekday, minItems: 1 } }, ["days"]),
              obj({ perWeek: { type: "integer", minimum: 1, maximum: 7 } }, ["perWeek"]),
            ],
          },
          time: { type: "string", description: "24-hour HH:MM" },
          minimum: str,
          protected: { type: "boolean" },
          measure: {
            anyOf: [
              obj({ type: { type: "string", enum: ["check"] } }, ["type"]),
              obj({ type: { type: "string", enum: ["count"] }, target: { type: "integer", minimum: 1 }, unit: str }, ["type", "target"]),
            ],
          },
          dayNotes: { ...obj(Object.fromEntries(weekday.enum.map((d) => [d, str]))), description: "what this habit means on each weekday, e.g. the workout split" },
          fromWeek: { type: "integer", minimum: 1, description: "the plan week this habit starts in" },
          notes: md,
        },
        ["key", "name"],
      ),
    },
    meals: obj(
      {
        slots: strings,
        days: obj(Object.fromEntries(weekday.enum.map((d) => [d, { type: "array", items: mealSlot }]))),
      },
      ["days"],
    ),
    recipes: {
      type: "array",
      items: obj({ key: str, title: str, servings: int, minutes: int, ingredients: strings, steps: md, tags: strings, notes: md }, ["key", "title"]),
    },
    prep: { type: "array", items: obj({ title: str, minutes: int, day: weekday, notes: md }, ["title"]) },
    groceries: { type: "array", items: obj({ name: str, qty: str, category: str }, ["name"]) },
    guide: { type: "array", items: obj({ title: str, body: md }, ["title", "body"]) },
  },
  ["format", "name"],
);
