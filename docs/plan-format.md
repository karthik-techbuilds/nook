# Daybook plan format (`daybook.plan/v1`)

A plan is one JSON file. Paste it into **Import** in the app, choose **Just me** or a shared space, check the preview of changes, then apply.

This page is also written for Claude. Paste it into a Claude Project's instructions, or at the end of a planning chat, then ask: *"Export the plan as a daybook.plan/v1 file."*

---

## Instructions for Claude

When asked to export a plan for Daybook:

1. Reply with **one JSON object** in a single ```json code block. No comments inside the JSON.
2. Include only the sections the plan covers. **A section left out is not changed in the app**, so a weekly meal plan doesn't need the habits.
3. Use structured fields only where listed below. Put everything else (why, how, tips, variations) in `notes` or `guide` pages as Markdown. Fields you invent are kept and shown, but the app won't act on them.
4. Keep habit `key`s stable across versions of the same plan. The key is how the app keeps streaks when a habit changes. Use lowercase with dashes (`post-meal-walk`). Never reuse a key for a different habit.
5. Weekdays are `mon` `tue` `wed` `thu` `fri` `sat` `sun`. Times are 24-hour `HH:MM`. Dates are `YYYY-MM-DD`.
6. People in a shared space are named by username (`for`, `participants`). Ask for usernames if you don't know them.
7. Write the grocery list already combined across the week's recipes, with quantities, grouped by `category`.
8. No medical advice. Keep calorie targets moderate and point to a doctor for medical conditions.
9. Energy (1–10) and hours of sleep are logged every day in the app already. Don't add habits for them. See "What the app does without a plan" below.

---

## Top level

```json
{
  "format": "daybook.plan/v1",
  "name": "Week of 5 Oct",
  "startsOn": "2026-10-05",
  "notes": "Markdown about the plan as a whole",
  "targets": { "kcal": 1850, "proteinG": 85, "waterL": 3 },
  "phases": [],
  "habits": [],
  "goals": [],
  "todos": [],
  "meals": {},
  "recipes": [],
  "prep": [],
  "groceries": [],
  "guide": []
}
```

| Field | Required | Meaning |
| --- | --- | --- |
| `format` | yes | Always `"daybook.plan/v1"` |
| `name` | yes | Shown in the app and in import history |
| `startsOn` | no | The day week 1 starts. Phases and a habit's `fromWeek` count from here. Habits aren't due before it. |
| `targets` | no | Reference numbers, shown not enforced. Known keys: `kcal`, `proteinG`, `waterL`. Others are kept. |
| `phases` | no | `[{ "name", "weeks": [first, last], "focus", "notes" }]` |

## `habits`

```json
{
  "key": "gym",
  "name": "Gym or swim",
  "schedule": { "days": ["mon", "tue", "thu", "fri", "sat"] },
  "time": "07:45",
  "minimum": "15 minutes, any workout",
  "protected": false,
  "measure": { "type": "check" },
  "completion": "each",
  "participants": ["kak"],
  "dayNotes": { "mon": "Upper push", "tue": "Lower body", "thu": "Pull", "fri": "Full body", "sat": "Circuit" },
  "notes": "Sessions capped at 45 minutes. If sore, do the recovery walk instead."
}
```

| Field | Required | Meaning |
| --- | --- | --- |
| `key` | yes | Stable id, lowercase with dashes, unique in the plan |
| `name` | yes | What's shown |
| `schedule` | no | `"daily"` (default), `{ "days": [...] }` or `{ "perWeek": 3 }` (any 3 days) |
| `time` | no | When it usually happens. Used for ordering and, later, reminders. |
| `minimum` | no | The scaled-down version that still keeps the streak |
| `protected` | no | `true` pins it to the top of Today (e.g. spiritual practice) |
| `measure` | no | `{ "type": "check" }` (default, and left out when the app exports a plan) or `{ "type": "count", "target": 3, "unit": "walks" }` |
| `completion` | shared spaces only | `"each"`: everyone taking part has their own streak (default). `"any"`: one tick covers the whole space (e.g. "Sunday prep done"). |
| `participants` | shared spaces only | Usernames taking part. Left out: unchanged, and a new habit starts with whoever imported it. |
| `dayNotes` | no | One line per weekday, shown on Today next to the habit: the workout split, which walk route. |
| `fromWeek` | no | The plan week it starts in (week 1 is `startsOn`). Use it for phases: `"fromWeek": 6` for a habit phase 2 adds. |
| `notes` | no | Markdown. **Left out, the habit keeps its current notes**, which may have been written in the app. `""` clears them. |

On import, a habit whose key is missing from the file is **archived**, not deleted. Its history comes back if the key returns.

## `goals`

What the habits are for. Added or updated by `key`, never removed by an import.

```json
{
  "key": "lose-6kg",
  "title": "Lose 6 kg",
  "by": "2027-02-20",
  "habits": ["training", "post-meal-walks", "early-dinner"],
  "notes": "From 78 to 72 kg, about 0.3 kg a week. Weigh in on the first Sunday of each month."
}
```

| Field | Required | Meaning |
| --- | --- | --- |
| `key` | yes | Stable id, lowercase with dashes |
| `title` | yes | What's shown |
| `by` | no | Target date |
| `habits` | no | Habit keys in the same plan that serve this goal. The app shows their streaks with the goal. |
| `done` | no | `true` marks it achieved, `false` reopens it. Left out: unchanged. |
| `notes` | no | Markdown. Left out, the goal keeps its current notes. |

## `todos`

One-off tasks, separate from habits. Each is added unless an open to-do with the same title already exists, so re-importing changes nothing. An import never removes or ticks off a to-do.

```json
{ "title": "Buy a kitchen scale", "due": "2026-10-10", "goal": "lose-6kg", "notes": "Digital, 1 g steps" }
```

`due` (a date) and `goal` (a goal `key`) are optional.

## `meals`

The week repeats until a new `meals` section replaces it.

```json
{
  "slots": ["breakfast", "lunch", "snack", "dinner"],
  "days": {
    "mon": [
      { "slot": "breakfast", "title": "Overnight oats", "recipe": "overnight-oats" },
      { "slot": "dinner", "title": "Moong dal + rice", "recipe": "moong-dal" },
      { "slot": "lunch", "title": "Office canteen", "for": ["kak"], "kcal": 550, "proteinG": 25, "notes": "Sabzi first, then protein, small carb." }
    ]
  }
}
```

- `recipe` links to a recipe `key`, in this file or imported earlier.
- `for` (shared spaces): usernames this meal is for. Left out means everyone.
- `kcal` and `proteinG` (optional): per portion. Today adds up the day and shows it against `targets`.

## `recipes`

Added or updated by `key`. An import never removes recipes.

```json
{
  "key": "moong-dal",
  "title": "Moong dal (Instant Pot)",
  "servings": 4,
  "minutes": 25,
  "ingredients": ["1 cup yellow moong dal", "3 cups water", "1 tsp turmeric"],
  "steps": "1. Rinse dal.\n2. Pressure cook 6 min on high, natural release 10 min.\n3. Temper with ghee and cumin.",
  "tags": ["vegetarian", "no-onion-garlic"],
  "notes": "Freezes well."
}
```

## `prep`

The batch-prep checklist, replaced as a whole.

```json
{ "title": "Two dal batches", "minutes": 30, "day": "sun", "notes": "Moong and masoor" }
```

## `groceries`

The shopping list, replaced as a whole.

```json
{ "name": "Paneer", "qty": "400 g", "category": "Dairy" }
```

## `guide`

Reference pages in Markdown: a canteen cheat sheet, portion guide, seasonal rules, anything. Added or updated by `title`, never removed by an import.

```json
{ "title": "Canteen cheat sheet", "body": "**Pick order:** sabzi → protein → small carb\n\n…" }
```

---

## What the app does without a plan

- **Energy and sleep** are logged on Today every day (energy 1–10, hours slept) and appear in the weekly review. They aren't habits.
- **Pauses** for travel or illness are set in the app. Paused days never count as missed.
- **Notes** on habits and goals, **to-dos** and **goals** can be added and edited in the app, and an import keeps them.

## Not supported yet

Put these in `notes` or `guide` pages for now. Invented fields are kept, but the app won't act on them:

- Workout detail (exercises, sets, reps). `dayNotes` can carry each day's session name.
- Logging a number such as weight, or a 1–10 rating, as a habit.
- Day types (office, WFH, weekend) for meals. Name the variant in the meal's title or notes.
- Targets that step over time (bedtime 15 minutes earlier every 3 days). Use a fixed time and describe the steps in notes.
