import { z } from "zod";
import type { Plan } from "../plan/schema";

// In-app plan generation (docs/PLAN.md §6): the form, the request built from
// it, and the safety checks. No network here, so it's all unit-tested.
//
// Only what the plan needs leaves the app: no names, usernames, location or
// past logs. Free text is scrubbed of emails, phone numbers and people's names.

export const AGE_RANGES = ["18–24", "25–34", "35–44", "45–54", "55–64", "65+"] as const;
export const GOALS = { lose: "Lose weight", maintain: "Maintain weight", gain: "Gain weight", fitness: "Get fitter" } as const;
export const ACTIVITY = {
  sedentary: "Mostly sitting",
  light: "Lightly active",
  moderate: "Moderately active",
  very: "Very active",
} as const;
export const SEX = { female: "Female", male: "Male", unsaid: "Prefer not to say" } as const;
export const DIETS = ["vegetarian", "eggetarian", "vegan", "no onion or garlic", "jain", "gluten-free", "dairy-free"] as const;
export const SECTIONS = { habits: "Habits", meals: "Meals, recipes, prep and groceries", guide: "Guide pages" } as const;

const blankToUndefined = (v: unknown) => (v === "" || v === null ? undefined : v);
const num = (min: number, max: number, label: string) =>
  z.coerce.number({ error: `${label}: enter a number` }).min(min, `${label}: at least ${min}`).max(max, `${label}: at most ${max}`);
// A blank box means "not given", not zero.
const optionalNum = (min: number, max: number, label: string) => z.preprocess(blankToUndefined, num(min, max, label).optional());
const freeText = z.string().trim().max(600, "Keep each text box under 600 characters").default("");

export const generateFormSchema = z
  .object({
    destination: z.string().min(1),
    goal: z.enum(Object.keys(GOALS) as [keyof typeof GOALS], { error: "Pick a goal" }),
    weeks: num(1, 12, "Weeks"),
    sections: z.array(z.enum(Object.keys(SECTIONS) as [keyof typeof SECTIONS])).min(1, "Pick at least one thing to plan"),
    ageRange: z.enum(AGE_RANGES, { error: "Pick an age range" }),
    sex: z.enum(Object.keys(SEX) as [keyof typeof SEX]).default("unsaid"),
    heightCm: num(120, 230, "Height"),
    weightKg: num(30, 250, "Weight"),
    targetWeightKg: optionalNum(30, 250, "Target weight"),
    activity: z.enum(Object.keys(ACTIVITY) as [keyof typeof ACTIVITY], { error: "Pick an activity level" }),
    exerciseDays: num(0, 7, "Exercise days"),
    people: num(1, 12, "People eating"),
    diets: z.array(z.enum(DIETS)).default([]),
    dietNotes: freeText,
    equipment: freeText,
    injuries: freeText,
    notes: freeText,
    // Checkbox: present means on.
    keepHabits: z.preprocess((v) => v === "on" || v === true, z.boolean()),
  })
  .superRefine((f, ctx) => {
    if (f.goal === "lose" && f.targetWeightKg !== undefined && f.targetWeightKg >= f.weightKg) {
      ctx.addIssue({ code: "custom", path: ["targetWeightKg"], message: "Target weight should be below your weight to lose weight" });
    }
    if (f.goal === "gain" && f.targetWeightKg !== undefined && f.targetWeightKg <= f.weightKg) {
      ctx.addIssue({ code: "custom", path: ["targetWeightKg"], message: "Target weight should be above your weight to gain weight" });
    }
  });
export type GenerateForm = z.output<typeof generateFormSchema>;

// FormData → form values: checkbox groups become arrays.
export function readForm(fd: FormData) {
  return generateFormSchema.safeParse({
    ...Object.fromEntries([...fd.entries()].filter(([k]) => k !== "sections" && k !== "diets")),
    sections: fd.getAll("sections"),
    diets: fd.getAll("diets"),
  });
}

// ------------------------------------------------------------ scrubbing

const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/g;
// 10+ digits, allowing spaces, dashes, dots and brackets between them (+91 98765 43210).
// Shorter runs are left alone: dates, "1500-1800 kcal".
const PHONE = /\+?\d[\d\s().-]{8,}\d/g;
// Parts of a display name that are ordinary words ("Me (test)", "The Cook") stay.
const COMMON = new Set(["the", "and", "you", "her", "him", "his", "she", "test", "mom", "dad", "home", "cook", "for", "not"]);
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// `names`: your own and your housemates' names and usernames.
export function scrub(text: string, names: string[]): string {
  let out = text.replace(EMAIL, "[email]").replace(PHONE, (m) => (m.replace(/\D/g, "").length >= 10 ? "[phone]" : m));
  // Whole names always; single parts of a name only when they look like a name.
  const parts = names.flatMap((n) => n.split(/[\s()]+/)).filter((w) => w.length >= 3 && !COMMON.has(w.toLowerCase()));
  const words = [...new Set([...names, ...parts].map((n) => n.replace(/^@/, "").trim()))]
    .filter((n) => n.length >= 2)
    .sort((a, b) => b.length - a.length);
  for (const w of words) out = out.replace(new RegExp(`(?<![\\w@])@?${escape(w)}(?!\\w)`, "gi"), "[name]");
  return out;
}

// ------------------------------------------------------------ the request

export const MIN_KCAL = 1200;
export const MAX_WEEKLY_LOSS = 0.01; // share of body weight

export function weeklyChangeKg(f: GenerateForm) {
  return f.targetWeightKg === undefined ? undefined : (f.targetWeightKg - f.weightKg) / f.weeks;
}

// Warnings shown on the review screen, before anything is sent.
export function checkForm(f: GenerateForm): string[] {
  const warnings: string[] = [];
  const change = weeklyChangeKg(f);
  if (f.goal === "lose" && change !== undefined && -change > f.weightKg * MAX_WEEKLY_LOSS) {
    warnings.push(
      `Reaching ${f.targetWeightKg} kg in ${f.weeks} weeks means losing ${(-change).toFixed(1)} kg a week, more than 1% of your weight. The plan will aim for a slower, safer pace.`,
    );
  }
  const bmi = f.weightKg / (f.heightCm / 100) ** 2;
  if (f.goal === "lose" && bmi < 18.5) warnings.push("Your weight is already below the healthy range for your height. Please talk to a doctor before trying to lose weight.");
  return warnings;
}

export function buildPrompt(
  f: GenerateForm,
  opts: { startsOn: string; isSpace: boolean; names: string[]; existingHabits?: string[] },
): string {
  const s = (t: string) => scrub(t, opts.names);
  const change = weeklyChangeKg(f);
  const header = [
    `Make a ${f.weeks}-week plan starting ${opts.startsOn} (a Monday) as a daybook.plan/v1 file.`,
    `Goal: ${GOALS[f.goal]}`,
    `Plan: ${f.sections.map((x) => SECTIONS[x]).join("; ")}`,
    opts.isSpace && `This is a shared household plan for ${f.people} people. The details below are for the person asking.`,
    !opts.isSpace && f.people > 1 && `Meals are cooked for ${f.people} people.`,
    f.sections.includes("habits") && opts.existingHabits?.length &&
      `I'm keeping my current habits, so add only new ones that fit around them. Current habits: ${opts.existingHabits.map(s).join("; ")}.`,
  ];
  const about = [
    "About me:",
    `- Age range: ${f.ageRange}`,
    `- Sex: ${SEX[f.sex]}`,
    `- Height: ${f.heightCm} cm`,
    `- Weight: ${f.weightKg} kg`,
    change !== undefined && `- Target weight: ${f.targetWeightKg} kg (${change > 0 ? "+" : ""}${change.toFixed(2)} kg a week as asked)`,
    `- Activity: ${ACTIVITY[f.activity]}`,
    `- Days a week I can exercise: ${f.exerciseDays}`,
    f.diets.length > 0 && `- Diet: ${f.diets.join(", ")}`,
    f.dietNotes && `- Diet notes: ${s(f.dietNotes)}`,
    f.equipment && `- Equipment and kitchen: ${s(f.equipment)}`,
    f.injuries && `- Injuries or conditions: ${s(f.injuries)}`,
    f.notes && `- Other notes: ${s(f.notes)}`,
  ];
  return [header, about].map((block) => block.filter(Boolean).join("\n")).join("\n\n");
}

// Rules added to the format doc for every generated plan.
export const SAFETY_RULES = `
## Rules for generated plans

- Reply with only the JSON object. Always set "format" to "daybook.plan/v1".
- Don't use "for" or "participants": you don't know anyone's username.
- Weight loss: aim for 0.25–0.75% of body weight a week, never more than 1%, whatever pace was asked for. Keep daily calories at ${MIN_KCAL} kcal or more.
- Put the daily calorie and protein targets in "targets" (kcal, proteinG, waterL), and the planned weekly weight change in kg as "targets.weeklyChangeKg" (negative for loss).
- Work around every injury or condition mentioned: no exercise that loads an injured area, and say in a guide page titled "Safety notes" how the plan handles each one. Anyone with a medical condition should check the plan with their doctor.
- Respect every diet rule exactly. Use only the equipment listed.
- Build up gradually: start habits small and use "minimum" for a scaled-down version.
- If meals are asked for: include recipes for the meals, a batch-prep list and one combined grocery list for a week, with quantities for the number of people.
- Meals, prep and groceries describe one week, which repeats in the app until a new plan replaces it. Don't number days beyond Sunday. For a longer plan, describe how meals change in later phases in the phase notes.
- Use phases when the plan is longer than 2 weeks.
- This isn't medical advice, and the plan shouldn't pretend to be.
`.trim();

// ------------------------------------------------------------ checking the result

// Words that say nothing about which body part or condition it is.
const VAGUE = new Set(["sore", "left", "right", "pain", "painful", "mild", "minor", "bad", "weak", "old", "injury", "injured", "issue", "issues", "problem", "problems", "chronic", "slight", "some", "have", "with", "the", "my", "both", "lower", "upper"]);

// Warnings on a generated plan, shown above the import preview.
export function checkPlan(plan: Plan, f: GenerateForm): string[] {
  const warnings: string[] = [];
  const kcal = plan.targets?.kcal;
  if (kcal !== undefined && kcal < MIN_KCAL) warnings.push(`The plan sets ${kcal} kcal a day, below ${MIN_KCAL}. Don't follow it without a doctor or dietitian.`);

  const change = Number((plan.targets as Record<string, unknown> | undefined)?.weeklyChangeKg);
  if (Number.isFinite(change) && -change > f.weightKg * MAX_WEEKLY_LOSS) {
    warnings.push(`The plan aims to lose ${(-change).toFixed(1)} kg a week, more than 1% of your weight. That's faster than is safe.`);
  }

  // Each injury or condition ("sore left knee, thyroid") should be named in the Safety notes page.
  if (f.injuries) {
    const safety = (plan.guide ?? []).filter((g) => /safety/i.test(g.title)).map((g) => `${g.title} ${g.body}`.toLowerCase()).join(" ");
    const missed = f.injuries
      .split(/[,;\n]|\band\b/)
      .map((item) => item.trim())
      .filter((item) => {
        const words = (item.toLowerCase().match(/[a-z]{3,}/g) ?? []).filter((w) => !VAGUE.has(w));
        return words.length > 0 && !words.some((w) => safety.includes(w.replace(/s$/, "")));
      });
    if (missed.length) {
      warnings.push(`The plan's safety notes don't mention: ${missed.join(", ")}. Check the exercises carefully before starting.`);
    }
  }

  const missing = f.sections.filter((x) => (x === "meals" ? !plan.meals : !plan[x]?.length));
  if (missing.length) warnings.push(`The plan left out: ${missing.map((x) => SECTIONS[x].toLowerCase()).join(", ")}.`);
  return warnings;
}
