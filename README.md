# Nook

A shared daily planner for habits, meals and goals. Plans can be built in a Claude chat and imported in one step, or generated in the app with an LLM.

Nook is a personal project, built with [Claude Code](https://claude.com/claude-code). Stack: Next.js 16 (App Router) as a PWA, TypeScript, Supabase (auth, Postgres, row-level security), deployed on Vercel.

## Features

- **Spaces:** private groups for the people you live with. Each space sees only its own members and shared data, and one person can be in several spaces.
- **Today:** a daily check-in. Tap to tick, use "Minimum" for a scaled-down day, count things like water, and log energy and sleep. Yesterday stays editable.
- **Habits:** streaks with a "don't miss twice" rule, an 8-week calendar, pausing, and shared habits that housemates can join or leave.
- **Meals:** Week, Prep, Groceries and Guide tabs. Prep and grocery ticks sync live between housemates, prep steps have timers, and the grocery list copies as text.
- **Goals and to-dos,** linked to the habits that serve them.
- **Plan import:** paste a `daybook.plan/v1` file, preview exactly what will change, then apply it. The format is documented in [`docs/plan-format.md`](docs/plan-format.md).
- **Your data:** export everything as JSON, or delete your account, from Settings.

## AI features

- **Claude connector (MCP server).** A remote MCP server at `/api/mcp` lets Claude read your week and import new plans directly, without copy and paste. It offers six tools (`get_plan_format`, `list_spaces`, `get_my_week`, `get_plan`, `preview_plan`, `import_plan`). Sign-in uses Supabase's OAuth server, so every call runs as you, under the same row-level security as the app, and Claude previews changes and asks before importing. Code: [`src/lib/mcp/`](src/lib/mcp/).
- **Plan generation.** A short form builds a plan with an LLM (Gemini free tier). Output is structured JSON checked against the plan schema, personal details are scrubbed before anything is sent, each user has a daily cap, and the app shows exactly what will be sent first. All model calls go through one provider module, so switching models means changing one file. Code: [`src/lib/ai/`](src/lib/ai/).
- **Claude bridge without an API.** Copy the format instructions into a Claude Project once, then copy your week (streaks, misses, energy and sleep, current plan) into a chat for a review and paste back the plan Claude sends.

The design decisions and build order are in [`docs/PLAN.md`](docs/PLAN.md). Example plans: [`plans/examples/starter-plan.json`](plans/examples/starter-plan.json) and [`plans/examples/sample-household-week.json`](plans/examples/sample-household-week.json).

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

## License

[MIT](LICENSE)
