// Choices on the Generate form. Kept apart from request.ts so the form's
// browser code doesn't pull in zod.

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
