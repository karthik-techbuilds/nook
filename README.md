# Nook

A personal app for you and the people you live with: habits and streaks, weekly meal prep, and plans imported from Claude. Personal finances come later.

The MVP plan and decisions are in [`docs/PLAN.md`](docs/PLAN.md).

- **Private groups.** Each group sees only its own members and shared data. One person can be in several groups.
- **Habits** — daily check-ins and streaks (scope TBD: personal-only vs. visible to the group).
- **Health & fitness** — logging weight, workouts, and other personal metrics (scope TBD).
- **Expenses** — personal spending, possibly split/shared within a group (scope TBD).

Stack: Next.js 16 (App Router), Supabase (auth + Postgres + row-level security).

Built so far: sign-in, the app shell, spaces (create, invite, join, leave), and **plan import**: paste a `daybook.plan/v1` file from Claude, preview the changes, apply. **Today** is the daily check-in: tap to tick, "Minimum" for a scaled-down day, counts for things like water, streaks with "don't miss twice", energy and sleep, and yesterday stays editable. **Habits** shows streaks, an 8-week calendar, pause and join/leave for shared habits. **Meals** has Week, Prep, Groceries and Guide tabs: prep and grocery ticks are shared live with housemates, prep steps have timers, and the grocery list copies as text for Instamart or WhatsApp. **Import** also has the Claude bridge: copy the format instructions into a Claude Project once, then copy your week (streaks, misses, energy and sleep, current plan) into a chat for a review and paste back the plan Claude sends. **Settings** exports all your data as JSON and can delete your account. **Generate** (from Import) builds a plan from a short form with the Gemini free tier, showing exactly what's sent first; it needs `GEMINI_API_KEY` (see `.env.example`).

- Plan format, including instructions for Claude: [`docs/plan-format.md`](docs/plan-format.md)
- A starter plan: [`plans/examples/starter-plan.json`](plans/examples/starter-plan.json). A sample shared week: [`plans/examples/sample-household-week.json`](plans/examples/sample-household-week.json)

## Setup

### 1. Supabase
1. Create a project on your **personal** Supabase account. Pick the Mumbai region (`ap-south-1`).
2. Open **SQL Editor** and run each file in [`supabase/migrations/`](supabase/migrations/) in order (`0001`, `0002`, …).
3. **Authentication → Sign In / Providers → Email:** keep it enabled and turn **Confirm email OFF**. Sign-in is username + 6-digit PIN; behind the scenes each username is a placeholder email that never receives mail, so nothing is ever sent and no SMTP is needed.
4. Turn **Allow anonymous sign-ins** off (the app doesn't use them).
5. **Authentication → URL Configuration.** Set the Site URL to your deployed URL.
6. **Project Settings → API Keys.** Copy the URL, the publishable key and the secret key.

### 2. Run locally
```bash
cp .env.example .env.local   # fill in the three values
npm install
npm run dev                  # http://localhost:3000
```

### 3. Deploy
Import the repo into Vercel on your personal account and add the same three environment variables.

## Tests
```bash
npm test          # unit tests (plan format, preview)
npm run test:db   # imports, check-ins and live groceries against your Supabase project, as throwaway users it deletes afterwards
```

## Forgot PIN
There's no email, so PIN resets are done by whoever runs the app:
```bash
node --env-file=.env.local scripts/reset-pin.mjs <username> <new 6-digit PIN>
```

## Notes
- The secret key is used only in admin scripts (like PIN reset). Everything else runs as the signed-in user under row-level security.
- In the app, a group is called a **space**. Create one under Spaces and share its invite link. An owner can replace a leaked link.
- The placeholder sign-in domain stays `users.habit-tracker.app` after the rename, so existing accounts keep working.
