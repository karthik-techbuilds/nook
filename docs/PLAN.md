# MVP plan: meal prep, habits and shared spaces

Status: steps 1–5 built, step 6 code ready (needs a Gemini key and migrations 0005–0006), step 8 (Claude connector) built, step 9 (goals, to-dos, home redesign) built · 4 Oct 2026

The first release does three things well:

1. **Weekly meal prep for a household**: a week of meals, a batch-prep checklist and a shared grocery list.
2. **Streaks for gym and other habits**, private or shared.
3. **Importing plans made in a Claude chat** so they go live in the app.

Finance, reminders, sleep shift, body check-ins and workout logging come later (see the end). The data model already allows for them.

---

## 1. Core idea: personal items and spaces

Everything in the app belongs to exactly one **scope**:

| Scope | Who sees it | Examples |
| --- | --- | --- |
| **Me** (private) | Only you | Spiritual practice, reading, personal gym plan, energy and sleep |
| **A space** (shared) | Every member of that space | The household meal plan and groceries, a shared gym goal with a friend |

- A **space** is the existing `groups` table. A household of people living together is one space. A gym buddy pair is another. One person can be in several spaces.
- **Today** combines your private items with the shared items from every space you take part in. One screen, many sources.
- Private stays private. Nothing moves from Me to a space unless you import or create it there.
- Leaving a space keeps the space's shared data with the space. Your own logs on its shared habits are deleted with you if you delete your account.

### Shared habits: two kinds

Two kinds of shared habit come up in practice:

| Completion | Meaning | Example |
| --- | --- | --- |
| `each` | Every participant tracks it and has their own streak. Members see each other's ticks. | "Gym 5x a week" with a friend, "read 20 min" as a household goal |
| `any` | One tick by anyone covers the whole space for that day. | "Sunday prep done", "dinner cooked at home", "kitchen cleaned" |

For `each` habits, members **opt in** (participants). Someone who doesn't go to the gym isn't counted as missing it.

### Customisation without forking

Shared things often need small personal differences:

- **Meal slots** can name who they're for (`for: ["kak"]`). Default is everyone. This covers different diets in one kitchen, such as one person eating eggs.
- **Shared habits** may get a per-person override later (own time or own minimum version). The table for this is planned but not in MVP.
- Anything that doesn't fit goes in `notes` (Markdown) or `extra` fields (section 3).

---

## 2. Streak rules

| Rule | Behaviour |
| --- | --- |
| Schedule | `daily`, specific `days` (mon to sun), or `perWeek: N` (any N days in a week) |
| Logged status | `done` or `scaled` (minimum version). Both keep the streak. Scaled looks different, never like a failure. |
| Missed | Not stored. A scheduled day with no log is a miss once that day has ended. |
| Streak (daily or days) | Consecutive *scheduled* days done or scaled. Unscheduled days don't break it. |
| Streak (perWeek) | Consecutive weeks where the target was met |
| Today | Not a miss until the day ends, so the streak doesn't drop at 9am |
| Don't miss twice | If the last scheduled day was missed, the habit shows a calm "don't miss twice" tag |
| Pause | Mark a date range as paused (travel, illness), for one habit or all. Paused days are skipped, not missed. |
| Counts | Habits can be a count with a target (post-meal walks 0 to 3, water litres). Reaching the target counts as done. |
| Day boundary | Each user has a timezone and a "day starts at" hour (default 4am), so a 12:30am tick still counts for the evening before |
| Mistakes | Tapping again undoes. Yesterday stays editable all of today. |
| Tone | No red, no "streak lost" screens. Show "best streak" next to current. |

Streaks are computed in the app from the last ~400 days of logs. No stored counters that can drift.

---

## 3. Plan format (`daybook.plan/v1`)

> The app was called "Daybook" before it was renamed Nook. The format identifiers (`daybook.plan/v1`, `daybook.export/v1`) keep the old name so existing plan files and Claude project instructions keep working.

One JSON format serves Claude imports, your seed plan, templates shared with friends, and data export.

**Principle: fields only where the app acts, free text for everything else.**

### Sections

Every section is optional. **An import changes only the sections it contains.** A weekly meal-plan import never touches your habits.

```jsonc
{
  "format": "daybook.plan/v1",
  "name": "Week of 5 Oct",
  "startsOn": "2026-10-05",

  "habits": [
    {
      "key": "gym",                       // stable id: re-import updates, streaks survive
      "name": "Gym or swim",
      "schedule": { "days": ["mon","tue","thu","fri","sat"] },  // or "daily" / { "perWeek": 3 }
      "time": "07:45",
      "minimum": "15 min walk-in session",
      "protected": false,
      "completion": "each",               // shared spaces only: each | any
      "measure": { "type": "check" },     // or { "type": "count", "target": 3, "unit": "walks" }
      "notes": "Markdown: form cues, what changes in week 6 …"
    }
  ],

  "meals": {
    "slots": ["breakfast", "lunch", "snack", "dinner"],
    "days": {
      "mon": [
        { "slot": "breakfast", "title": "Overnight oats", "recipe": "overnight-oats" },
        { "slot": "dinner", "title": "Moong dal + rice", "recipe": "moong-dal", "for": ["kak", "priya"] }
      ]
    }
  },

  "recipes": [
    {
      "key": "moong-dal",
      "title": "Moong dal (Instant Pot)",
      "servings": 4,
      "ingredients": ["1 cup moong dal", "…"],
      "steps": "Markdown, including Instant Pot timings",
      "tags": ["vegetarian", "no-onion-garlic"]
    }
  ],

  "prep": [
    { "title": "Soak chana", "minutes": 5, "notes": "Overnight Saturday" },
    { "title": "Two dal batches", "minutes": 30 }
  ],

  "groceries": [
    { "name": "Moong dal", "qty": "500 g", "category": "Pantry" },
    { "name": "Paneer", "qty": "400 g", "category": "Dairy" }
  ],

  "guide": [
    { "title": "Canteen cheat sheet", "body": "Markdown …" },
    { "title": "Anti-bloating rules", "body": "Markdown …" }
  ]
}
```

### Flexibility rules

- Every item has an optional `notes` (Markdown) field.
- `guide` holds titled Markdown pages of any length, with no schema.
- **Unknown fields are kept, not rejected.** They're stored in an `extra` JSON column and shown as detail. A field moves into the format only when the app needs to act on it.
- The grocery list comes **from Claude**, already combined. That avoids building an ingredient database. The app makes the list checkable and shared.

### Import flow

1. Paste JSON or upload a `.json` file.
2. Choose the destination: **Me** or a space.
3. The checks run. Errors appear in plain language, and a "copy errors for Claude" button sends them back for fixing.
4. A preview shows the changes: *"Habits: 2 new, 1 changed, 1 archived · Meals: replaces week of 5 Oct · 34 groceries"*.
5. Apply. Everything is written in one database transaction (a Postgres function), so a failed import changes nothing.
6. Every import is kept in history (raw JSON, who imported, when) for audit and rollback.

Habit rules on re-import:

- A habit missing from the file is **archived**, not deleted, so its history stays.
- If the same key returns, the habit comes back with its old streak history.

Meal plans **repeat weekly until replaced**, so a week with no fresh import still has a plan.

### Claude bridge, without an API

- **"Copy instructions for Claude"**: copies the format spec and rules. Best placed in a Claude Project's instructions.
- **"Copy my week for Claude"**: copies the last 7 days (habits, streaks, misses, energy and sleep, notes) as a prompt for review, ending with each scope's current habits and meals as plan JSON so Claude's changes keep the same keys. Prep, groceries, recipes and guide pages are left out to keep it short: an import never removes recipes or guide pages, and Claude rewrites prep and groceries with the meals.
- Both buttons live on the Import screen, next to where Claude's reply gets pasted.

### Export

Settings → **Export all my data** downloads one JSON file (`daybook.export/v1`): profile, spaces, every plan you can see as a re-importable `daybook.plan/v1` file, archived habits, your own ticks only (never a housemate's), pauses, energy and sleep, and the imports you made.

---

## 4. Data model (migration `0002`)

Shared columns on scoped tables:

- `user_id uuid null` and `group_id uuid null`, with `check (num_nonnulls(user_id, group_id) = 1)`.
- An RLS helper `can_see(user_id, group_id)` returns `user_id = auth.uid() or is_group_member(group_id)`.

| Table | Purpose | Notes |
| --- | --- | --- |
| `profiles` (existing) | Add `timezone`, `day_start_hour` | |
| `plan_imports` | History of every import | scope, imported_by, raw `jsonb`, summary |
| `habits` | Habit definitions | scope, `key` (unique per scope), name, schedule `jsonb`, time, minimum, protected, completion, measure `jsonb`, notes, `extra jsonb`, sort, archived_at |
| `habit_participants` | Who tracks a shared `each` habit | (habit_id, user_id) |
| `habit_logs` | One tick | habit_id, user_id, date, status `done\|scaled`, value (counts), note. Unique (habit, user, date). |
| `habit_pauses` | Paused ranges | user_id, habit_id null (= all), from, to, reason |
| `day_logs` | Energy and sleep (private) | user_id, date, energy 1 to 10, sleep_hours, note |
| `meal_plans` | A week template | scope, name, starts_on, slots, import_id |
| `meal_slots` | Planned meal | plan_id, weekday, slot, title, recipe_key, `for` (user ids, null = all), notes, extra |
| `recipes` | Recipe library | scope, key, title, servings, ingredients `text[]`, steps md, tags, extra |
| `prep_tasks` | Batch-prep checklist | plan_id, title, minutes, sort, done_by, done_at, notes |
| `grocery_items` | Shared shopping list | plan_id, name, qty, category, checked_by, checked_at |
| `guide_pages` | Markdown reference pages | scope, title, body, sort |

RLS:

- Every scoped table can be read by anyone `can_see` allows.
- Writes to space data are open to any member.
- `habit_logs` can only be inserted as yourself, and for a shared `each` habit only by a participant.
- `day_logs` are owner-only, always.

Realtime:

- `grocery_items` and `prep_tasks` publish changes, so two people shopping or cooking see ticks live.

---

## 5. Screens

| Screen | Contents |
| --- | --- |
| **Sign in / up** | Username + PIN (auth exists, UI doesn't yet) |
| **Today** (home) | Protected habits first, then the rest by time. One tap = done, long-press = scaled. Streak shown, "don't miss twice" tag, today's meals from your household, optional energy and sleep entry. Each shared item shows a small space label. |
| **Meals** | Week grid (days × slots), tap for recipe or notes. Tabs: **Week · Prep · Groceries · Guide**. Groceries are grouped by category, checkable, live-synced, with "copy as text" for Instamart. |
| **Habits** | Per-habit current and best streak, 8-week calendar, pause, archive |
| **Import** | Paste or upload, destination, preview, apply, history. "Plan with Claude" card: copy instructions, copy my week |
| **Spaces** | Create a space, invite code, join, members, leave |
| **Settings** | Name, timezone, day start, export all my data (JSON), delete my account |

Mobile-first, installable as a PWA (manifest and icon). Dark theme follows the system. Tap targets at least 44px.

---

## 6. Build order

Each step is usable on its own before the next starts.

| Step | Delivers | Done when |
| --- | --- | --- |
| **1. Shell** | Sign in/up, app layout and bottom nav, spaces (create, join, leave), PWA manifest | You and a housemate are in one space |
| **2. Plan format + import** | Zod schema, format doc, import screen with preview, `apply_plan` SQL function, history. First real plan drafted from the spec. | Your spec plan imports cleanly, and a re-import shows "no changes" |
| **3. Today + streaks** | Habit logging, streak engine with tests, don't-miss-twice, pause | You check in daily for a week |
| **4. Meals** | Week grid, recipes, prep checklist, live grocery list, guide pages | One Sunday shop and prep done from the app |
| **5. Claude bridge + export** | Copy-instructions, copy-my-week, JSON export | A plan built in Claude goes live without hand-editing |
| **6. In-app plan generation** | "Generate plan" form → minimal request (see below) → Gemini free tier → same import preview | A month's plan generated, previewed and applied in the app |

| **8. Claude connector (MCP)** | `/api/mcp` with plan tools, sign-in through Supabase's OAuth server, consent page | You review your week in Claude and it imports the new plan without copy and paste |
| **9. Goals, to-dos, home cards** | Goals and to-dos (private or shared, in plans and in the app), notes editable on habits and goals, per-day habit notes, start weeks, meal kcal and protein, Today as one card per section, accent and mode themes | Today shows habits, to-dos, meals, goals and check-in at a glance |
| **7. Open the doors** | Turn public sign-ups back on (`disable_signup: false`), set the Supabase site URL to the deployed address, delete the `dev_*` test users | Your housemate creates a real account and joins your space |

While building, sign-ups are **closed** on Supabase and `next dev` signs in automatically as `@dev_me` (`DEV_LOGIN_AS` / `DEV_LOGIN_PIN` in `.env.local`). Settings has a dev-only switch to `@dev_housemate` for testing shared spaces. Production builds ignore all of this.

### In-app AI (step 6)

- **Provider:** Gemini API free tier for now. All calls go through one server-only module, so switching to Claude means changing one file.
- **Only what's needed:** the request is built from form fields (age range, sex, height, weight, target, activity, diet rules, equipment, injuries). It never includes names, usernames, location or past logs. Member names, emails and phone numbers are stripped from free text.
- **Preview before sending:** the user sees exactly what goes to Google, and the app says the free tier may be reviewed by Google.
- **Structured output** against the plan schema, then the normal checks and import preview. AI output never skips the preview.
- **Safety checks before import:** warn under ~1,200 kcal a day, over ~1% body weight lost a week, or a plan that ignores a stated injury. Prompt rules ask for gradual loss and send medical conditions to a doctor. The app shows a "not medical advice" note.
- **Quota:** the API key stays server-side only (`GEMINI_API_KEY`, never `NEXT_PUBLIC_`), with a per-user daily cap so the shared free quota can't be used up.

Built (3 Oct 2026):

- **Generate** (`/generate`, linked from Import): form → "Review what will be sent" shows the exact request plus the fixed format and safety rules → Generate → the plan opens in the normal import form for the check and preview.
- `src/lib/ai/provider.ts` is the only file that calls Gemini (`generateContent`, structured JSON output, model `GEMINI_MODEL`, default `gemini-3.8-flash`). `src/lib/ai/request.ts` holds the form, scrubbing and safety checks. `src/lib/ai/server.ts` holds the cap and the flow.
- Daily cap: `AI_DAILY_LIMIT` per person per 24 hours (default 5), counted in `ai_requests` (migration `0005`), which keeps token counts only, never the request or the plan.
- Without a key, the review still works and **Copy request for Claude** sends the same request to Claude instead.
- **Keep my current habits** (on by default): current habit names are added to the request (shown on the review screen) and the current habits are put back in front of the generated ones, so a generated plan adds habits instead of archiving yours.
- Meals stay one repeating week; longer plans describe later changes in phase notes.
- Safety notes: each injury or condition listed must be named in the plan's "Safety notes" guide page, or the preview warns.
- One automatic retry when Gemini is overloaded (500/503).
- To switch on: apply `supabase/migrations/0005_ai_requests.sql` (and `0006_delete_account.sql` for account deletion), then set `GEMINI_API_KEY` in `.env.local` and in Vercel (Project → Settings → Environment Variables) and redeploy.

### Claude connector (step 8)

A remote MCP server, so Claude reads Nook and imports plans directly, on the Claude subscription (no API bill). It works in claude.ai (web and mobile), Claude Desktop and Claude Code. Copy and paste still works for anyone without it.

- **Endpoint:** `/api/mcp` (`mcp-handler`, stateless, so it runs as a normal Vercel function).
- **Sign-in:** Supabase's OAuth 2.1 server, with dynamic client registration. Claude finds it through `/.well-known/oauth-protected-resource/api/mcp`, sends you to `/oauth/consent` (username + PIN if signed out), and you tap Allow. The token is an ordinary Supabase access token for you, so **RLS applies exactly as in the app**. The connector never uses the secret key.
- **Tools** (`src/lib/mcp/tools.ts`): `get_plan_format`, `list_spaces`, `get_my_week`, `get_plan`, `preview_plan` (read-only), and `import_plan`, which runs the same checks and `apply_plan` transaction as the Import screen (`src/lib/plan/import.ts`) and lands in import history.
- **Writes apply directly** once you agree in chat: the server instructions tell Claude to preview, show the changes and ask first. Undo is a re-import from history.
- **Plans only** for now. Ticking habits or logging energy and sleep from Claude can come later.
- Revoke a connection: remove the connector in Claude. Supabase also lists the registered clients under Authentication → OAuth Apps.

To switch on: in Supabase, Authentication → OAuth Server: enable it, set the authorization path to `/oauth/consent` and allow dynamic registration (the site URL is already the Vercel address). Then in Claude: Settings → Connectors → Add custom connector → `https://daybook-life.vercel.app/api/mcp`.

---

## 7. Things worth handling now

Things that are cheap now and expensive to add later:

- **Stable keys and archiving**, so plan changes never wipe streak history.
- **Day boundary and timezone**, so late-night ticks land on the right day.
- **Pause mode**, so travel or illness doesn't wreck streaks. This is the most common reason people quit habit apps.
- **Partial imports**, so a weekly meal plan doesn't reset habits.
- **One tick covers the house (`any`)**, so shared chores don't need everyone to tick.
- **Opt-in participants**, so a shared goal never shows non-participants as failing.
- **`for` on meal slots**, so different diets work in one kitchen.
- **Live groceries**, for two people in the same store.
- **Import history**, so you can see who replaced the meal plan and roll back.
- **Data export and account deletion**, which you owe housemates and friends. Both built: deletion (`delete_my_account()`, migration `0006`) leaves each space the way Leave does, then deletes the sign-in, which cascades to everything personal.
- **Housemates who don't use Claude**: only one person needs to import. Everyone else just ticks.

---

### Step 9 notes (4 Oct 2026)

From a review Claude wrote after using the connector:

- **Built:** `dayNotes` on habits (shown on Today), `fromWeek` plus the plan's `startsOn` decide when a habit starts (an earlier tick counts as starting early), meal `kcal` and `proteinG` totalled against targets, `get_my_week` returns plain data through the connector (no instructions that read like the user's) with plan start, week and phase, goals and to-dos.
- **Documented:** `check` is the default measure and is left out on export; energy and sleep are built-in daily logs.
- **Later:** number and rating measures (weight), workout structure, day types, grocery `usedIn`, stepping schedules (sleep shift). The format doc lists them under "Not supported yet".
- Notes written in the app survive re-imports: a plan that leaves `notes` out keeps them; `""` clears.
- Navigation: Today · Habits · To-dos · Meals · Goals. Spaces moved to the header.
- Appearance (Settings, per device): System, Light or Dark; accent Sage, Ocean, Plum, Marigold or Graphite; colourful or calm sections. Tokens use CSS `light-dark()` in `globals.css`.
- Migration `0007_goals_todos.sql` (applied 4 Oct 2026).

## 8. Later (not in MVP)

- **Who's eating / away days**: grocery quantities adjust when someone travels.
- **Day types** (office, WFH, weekend) for meal and canteen variants.
- **Reminders** (web push), sleep shift planner, monthly body check-in.
- **Workout logger, swim tracker**, weekly review.
- **Shared goals with cumulative progress** ("household reads 24 books this year").
- **Finance**: personal expenses and household shared expenses or splits. These reuse the same Me/space scopes and RLS pattern.
- **Claude API** (automatic weekly review). Reuses the plan format.
- **More connector tools**: tick habits, log energy and sleep.
- **Per-member overrides** on shared habits.

## 9. Decisions (2 Oct 2026)

1. **App name:** Nook. The auth placeholder email domain stays `users.habit-tracker.app` so existing accounts keep working.
2. **Who can replace a space's meal plan:** any member, with import history visible to all.
3. **Shared habit ticks:** space members see each other's ticks on shared `each` habits only. Private habits are never visible.
4. **Meal plan cadence:** repeats weekly until replaced.
5. **In-app AI:** Gemini free tier with the minimal-data rules in step 6. Move to Claude if quality or terms require it.
