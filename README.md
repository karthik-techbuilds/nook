# Habit Tracker

A personal app for a small, close group of people to track daily habits, health & fitness, and personal expenses.

- **Private groups.** Each group sees only its own members and shared data. One person can be in several groups.
- **Habits** — daily check-ins and streaks (scope TBD: personal-only vs. visible to the group).
- **Health & fitness** — logging weight, workouts, and other personal metrics (scope TBD).
- **Expenses** — personal spending, possibly split/shared within a group (scope TBD).

Stack: Next.js 16 (App Router), Supabase (auth + Postgres + row-level security).

Only [`0001_init.sql`](supabase/migrations/0001_init.sql) exists so far — it sets up auth, profiles and groups. The habit/health/expense schemas come next, once their sharing rules are decided.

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

## Forgot PIN
There's no email, so PIN resets are done by whoever runs the app:
```bash
node --env-file=.env.local scripts/reset-pin.mjs <username> <new 6-digit PIN>
```

## Notes
- The secret key is used only in admin scripts (like PIN reset). Everything else runs as the signed-in user under row-level security.
- To start a new group, use the Groups screen (once built). To invite people, share a group's invite code; an owner can reset a leaked invite.
