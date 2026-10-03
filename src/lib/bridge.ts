import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isYours, loadHabits, loadProfile, todayFor, type HabitView } from "./checkins";
import { addDays, formatDay } from "./dates";
import { exportPlan } from "./plan/export";
import { describeMeasure, describeSchedule, formatTime } from "./plan/describe";
import type { DayState } from "./streaks";

// The Claude bridge without an API (docs/PLAN.md §3): text you copy into a
// Claude chat, and plans you paste back into Import.

type Space = { id: string; name: string; members: string[] };

async function loadSpaces(supabase: SupabaseClient): Promise<Space[]> {
  const { data } = await supabase.from("groups").select("id, name, group_members(profiles(username))").order("created_at");
  return (data ?? []).map((g) => ({
    id: g.id,
    name: g.name,
    members: g.group_members
      .map((m: { profiles: unknown }) => {
        const p = (Array.isArray(m.profiles) ? m.profiles[0] : m.profiles) as { username: string | null } | null;
        return p?.username;
      })
      .filter((u): u is string => Boolean(u)),
  }));
}

async function myUsername(supabase: SupabaseClient, userId: string) {
  const { data } = await supabase.from("profiles").select("username").eq("id", userId).single();
  return (data?.username as string | null) ?? null;
}

// docs/plan-format.md plus who's who, ready for a Claude Project's instructions.
// next.config.ts traces the doc into the server build.
export async function claudeInstructions(supabase: SupabaseClient, userId: string): Promise<string> {
  const [spec, username, spaces] = await Promise.all([
    readFile(path.join(process.cwd(), "docs/plan-format.md"), "utf8"),
    myUsername(supabase, userId),
    loadSpaces(supabase),
  ]);
  const about = [
    "## About me in Daybook",
    "",
    username ? `- My username is \`${username}\`.` : null,
    spaces.length
      ? `- Shared spaces I'm in: ${spaces.map((s) => `**${s.name}** (${s.members.map((m) => `\`${m}\``).join(", ")})`).join("; ")}. Use these usernames in \`for\` and \`participants\`.`
      : "- I'm not in any shared spaces yet, so plans are just for me. Leave out `for`, `participants` and `completion`.",
    "- I import each plan into either my private space or one shared space, so a plan file covers one of them.",
  ].filter((l) => l !== null);
  return `${spec.trim()}\n\n---\n\n${about.join("\n")}\n`;
}

const STATE_LABEL: Record<DayState, string> = {
  done: "done",
  scaled: "minimum",
  missed: "missed",
  open: "not done",
  paused: "paused",
  off: "rest day",
  before: "not started",
};

function habitLines(h: HabitView, today: string) {
  const { streak } = h;
  const unit = streak.unit === "weeks" ? "weeks" : "days";
  const facts = [
    describeSchedule(h.schedule),
    formatTime(h.time),
    describeMeasure(h.measure),
    h.minimum && `minimum: ${h.minimum}`,
    h.space && h.completion === "any" && "anyone's tick counts",
    `streak ${streak.current} ${unit} (best ${streak.best})`,
    streak.week && `this week ${streak.week.done}/${streak.week.target}`,
    streak.missedLast && "missed the last one",
  ].filter(Boolean);
  const days = h.calendar.map(
    (d) => `${formatDay(d.date, { weekday: "short" })} ${d.date === today && d.state === "open" ? "not yet" : STATE_LABEL[d.state]}`,
  );
  return [`- **${h.name}** (\`${h.key}\`${h.protected ? ", protected" : ""}): ${facts.join(" · ")}`, `  Last 7 days: ${days.join(", ")}`];
}

// The last 7 days as a prompt for a weekly review in Claude, ending with the
// current plan so Claude can send back changes that keep the same habit keys.
// Through the connector, Claude applies changes with its tools instead.
export async function myWeekForClaude(supabase: SupabaseClient, userId: string, { connector = false } = {}): Promise<string> {
  const profile = await loadProfile(supabase, userId);
  const today = todayFor(profile);
  const from = addDays(today, -6);
  const [habits, spaces, dayLogs, tickNotes, recipes] = await Promise.all([
    loadHabits(supabase, userId, profile, today, 7),
    loadSpaces(supabase),
    supabase.from("day_logs").select("date, energy, sleep_hours, note").eq("user_id", userId).gte("date", from).order("date"),
    supabase.from("habit_logs").select("date, note, habits(name)").eq("user_id", userId).gte("date", from).not("note", "is", null).order("date"),
    supabase.from("recipes").select("key, title, group_id").order("key"),
  ]);

  const out: string[] = [
    `Here's my week in Daybook, my habit app (${formatDay(from)} to ${formatDay(today)}, today is ${formatDay(today)}).`,
    "Please review it with me: what went well, where I slipped and what might explain it, and one or two small changes for next week. Days on the minimum version still count.",
    connector
      ? "If we change the plan, write a daybook.plan/v1 plan with only the sections that change, keeping existing habit keys, then preview_plan, show me the changes and import_plan once I agree."
      : "If we change the plan, export a daybook.plan/v1 file with only the sections that change, keeping existing habit keys. (The format rules are in my project instructions. If you don't have them, ask me for them.)",
  ];

  const mine = habits.filter(isYours);
  const groups = [
    { title: "Private habits", items: mine.filter((h) => !h.space) },
    ...spaces.map((s) => ({ title: `Shared habits in ${s.name}`, items: mine.filter((h) => h.space?.id === s.id) })),
  ].filter((g) => g.items.length);
  if (groups.length) {
    for (const g of groups) out.push("", `## ${g.title}`, "", ...g.items.flatMap((h) => habitLines(h, today)));
  } else {
    out.push("", "## Habits", "", "No habits yet.");
  }

  const days = (dayLogs.data ?? []).filter((d) => d.energy !== null || d.sleep_hours !== null || d.note);
  if (days.length) {
    out.push("", "## Energy and sleep", "");
    for (const d of days) {
      const parts = [d.energy !== null && `energy ${d.energy}/10`, d.sleep_hours !== null && `slept ${d.sleep_hours} h`, d.note && `"${d.note}"`];
      out.push(`- ${formatDay(d.date)}: ${parts.filter(Boolean).join(", ")}`);
    }
  }

  const notes = tickNotes.data ?? [];
  if (notes.length) {
    out.push("", "## My notes on check-ins", "");
    for (const n of notes) {
      const habit = (Array.isArray(n.habits) ? n.habits[0] : n.habits) as { name: string } | null;
      out.push(`- ${formatDay(n.date)}, ${habit?.name ?? "habit"}: ${n.note}`);
    }
  }

  // Habits and meals only: prep and groceries follow from the meals, and an
  // import never removes recipes or guide pages, so they can be left out.
  const scopes = [{ label: "Private plan", scope: { userId }, groupId: null as string | null }, ...spaces.map((s) => ({ label: `${s.name} plan (shared)`, scope: { groupId: s.id }, groupId: s.id }))];
  for (const { label, scope, groupId } of scopes) {
    const plan = await exportPlan(supabase, scope, ["habits", "meals"]);
    if (!plan) continue;
    const known = (recipes.data ?? []).filter((r) => r.group_id === groupId).map((r) => `\`${r.key}\` (${r.title})`);
    out.push("", `## Current ${label}`, "");
    if (known.length) out.push(`Recipes already in the app, which meals can link to by key: ${known.join(", ")}.`, "");
    out.push("```json", JSON.stringify(plan, null, 2), "```");
  }

  return out.join("\n") + "\n";
}
