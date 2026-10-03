// Kept apart from schema.ts so browser code that needs weekdays doesn't pull in zod.
export const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export type Weekday = (typeof WEEKDAYS)[number];
