import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isYours, loadHabits, loadProfile, todayFor, type HabitView } from "./checkins";
import { addDays, daysBetween, formatDay, weekdayOf } from "./dates";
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
  const head = `- **${h.name}** (\`${h.key}\`${h.protected ? ", protected" : ""}): ${facts.join(" · ")}`;
  const todayNote = h.dayNotes[weekdayOf(today)];
  const extra = todayNote ? [`  Today: ${todayNote}`] : [];
  if (h.startsOn && h.startsOn > today) return [head, `  Starts ${formatDay(h.startsOn)}, nothing due before then.`, ...extra];
  const days = h.calendar.map(
    (d) => `${formatDay(d.date, { weekday: "short" })} ${d.date === today && d.state === "open" ? "not yet" : STATE_LABEL[d.state]}`,
  );
  return [head, `  Last 7 days: ${days.join(", ")}`, ...extra];
}

type PlanRow = { scope_id: string; name: string; starts_on: string | null; phases: { name: string; weeks: [number, number] }[] };

// "Starts Mon 5 Oct (in 2 days)" or "Week 3 of 20, Phase 1".
function planStatus(plan: PlanRow, today: string) {
  if (!plan.starts_on) return "no start date";
  const days = daysBetween(today, plan.starts_on);
  if (days > 0) return `starts ${formatDay(plan.starts_on)} (in ${days} ${days === 1 ? "day" : "days"}), so nothing in it is due yet`;
  const week = Math.floor(-days / 7) + 1;
  const last = Math.max(0, ...(plan.phases ?? []).map((p) => p.weeks[1]));
  const phase = (plan.phases ?? []).find((p) => week >= p.weeks[0] && week <= p.weeks[1]);
  return [`started ${formatDay(plan.starts_on)}`, `week ${week}${last ? ` of ${last}` : ""}`, phase?.name].filter(Boolean).join(", ");
}

// The last 7 days for a weekly review, ending with the current plan so changes
// can keep the same habit keys.
// - Copy button: written as the user's own message, asking Claude for a review.
// - Connector (get_my_week): plain data only. A tool result that reads like the
//   user giving instructions can't be told apart from an injected prompt, so the
//   assistant decides what to do with it.
export async function myWeekForClaude(supabase: SupabaseClient, userId: string, { connector = false } = {}): Promise<string> {
  const profile = await loadProfile(supabase, userId);
  const today = todayFor(profile);
  const from = addDays(today, -6);
  const [habits, spaces, dayLogs, tickNotes, recipes, plans, goals, todos] = await Promise.all([
    loadHabits(supabase, userId, profile, today, 7),
    loadSpaces(supabase),
    supabase.from("day_logs").select("date, energy, sleep_hours, note").eq("user_id", userId).gte("date", from).order("date"),
    supabase.from("habit_logs").select("date, note, habits(name)").eq("user_id", userId).gte("date", from).not("note", "is", null).order("date"),
    supabase.from("recipes").select("key, title, group_id").order("key"),
    supabase.from("plans").select("scope_id, name, starts_on, phases"),
    supabase.from("goals").select("key, title, target_date, habit_keys, done_at, notes, scope_id").order("sort"),
    supabase.from("todos").select("title, due_on, goal_key, done_at, scope_id").or(`done_at.is.null,done_at.gte.${from}`).order("created_at"),
  ]);

  const out: string[] = connector
    ? [`Daybook data for ${formatDay(from)} to ${formatDay(today)} (today is ${formatDay(today)}). Days on the minimum version still count toward streaks.`]
    : [
        `Here's my week in Daybook, my habit app (${formatDay(from)} to ${formatDay(today)}, today is ${formatDay(today)}).`,
        "Please review it with me: what went well, where I slipped and what might explain it, and one or two small changes for next week. Days on the minimum version still count.",
        "If we change the plan, export a daybook.plan/v1 file with only the sections that change, keeping existing habit keys. (The format rules are in my project instructions. If you don't have them, ask me for them.)",
      ];

  const scopeLabel = (scopeId: string) => (scopeId === userId ? "Private" : `${spaces.find((s) => s.id === scopeId)?.name ?? "Shared"} (shared)`);
  const planRows = (plans.data ?? []) as PlanRow[];
  if (planRows.length) {
    out.push("", "## Plans", "");
    for (const p of planRows) out.push(`- ${scopeLabel(p.scope_id)}: **${p.name}**, ${planStatus(p, today)}`);
  }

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

  const goalRows = goals.data ?? [];
  if (goalRows.length) {
    out.push("", "## Goals", "");
    const streakOf = new Map(mine.map((h) => [h.key, h]));
    for (const g of goalRows) {
      const facts = [
        scopeLabel(g.scope_id),
        g.done_at ? "achieved" : g.target_date && `by ${formatDay(g.target_date)} (${daysBetween(today, g.target_date)} days left)`,
        ...(g.habit_keys as string[]).map((k) => {
          const h = streakOf.get(k);
          return h ? `${h.name} streak ${h.streak.current}` : `habit \`${k}\``;
        }),
      ].filter(Boolean);
      out.push(`- **${g.title}** (\`${g.key}\`): ${facts.join(" · ")}`);
      if (g.notes) out.push(`  Notes: ${g.notes.replace(/\s*\n\s*/g, " ")}`);
    }
  }

  const todoRows = todos.data ?? [];
  if (todoRows.length) {
    out.push("", "## To-dos", "");
    for (const t of todoRows) {
      const facts = [
        t.done_at ? "done" : t.due_on && (t.due_on < today ? `overdue since ${formatDay(t.due_on)}` : `due ${formatDay(t.due_on)}`),
        t.goal_key && `for goal \`${t.goal_key}\``,
        scopeLabel(t.scope_id),
      ].filter(Boolean);
      out.push(`- [${t.done_at ? "x" : " "}] ${t.title} (${facts.join(", ")})`);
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
