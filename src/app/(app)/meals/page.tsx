import type { Metadata } from "next";
import Link from "next/link";
import { GroceryList } from "./grocery-list";
import { GroceryAdd, MealAdd, PrepAdd } from "./meal-add";
import { MealEdit } from "./row-edit";
import { PrepList } from "./prep-list";
import { Markdown } from "@/components/markdown";
import { ui } from "@/components/ui";
import { loadProfile, todayFor } from "@/lib/checkins";
import { weekdayOf } from "@/lib/dates";
import { DAY_LONG } from "@/lib/plan/describe";
import { WEEKDAYS } from "@/lib/plan/schema";
import { loadDestinations } from "@/lib/plan/server";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Meals" };

const TABS = [
  { id: "week", label: "Week" },
  { id: "prep", label: "Prep" },
  { id: "groceries", label: "Groceries" },
  { id: "guide", label: "Guide" },
] as const;
type Tab = (typeof TABS)[number]["id"];
const DEFAULT_SLOTS = ["breakfast", "lunch", "snack", "dinner"];

export default async function MealsPage({ searchParams }: PageProps<"/meals">) {
  const params = await searchParams;
  const { supabase, userId } = await requireUser();

  // Which plans have any meal content. Spaces first: the household plan is the usual one.
  const { data: plans } = await supabase.from("plans").select("scope_id, group_id, name, meal_slots, groups(name)");
  const counts = await Promise.all(
    (plans ?? []).map(async (p) => {
      const n = await Promise.all(
        ["meal_slots", "prep_tasks", "grocery_items", "recipes", "guide_pages"].map((t) =>
          supabase.from(t).select("id", { count: "exact", head: true }).eq("scope_id", p.scope_id),
        ),
      );
      return n.reduce((s, r) => s + (r.count ?? 0), 0);
    }),
  );
  const scopes = (plans ?? [])
    .filter((_, i) => counts[i] > 0)
    .sort((a, b) => Number(!a.group_id) - Number(!b.group_id))
    .map((p) => {
      const space = Array.isArray(p.groups) ? p.groups[0] : p.groups;
      return { ...p, label: p.group_id ? space?.name ?? "Space" : "Mine" };
    });

  if (!scopes.length) {
    const [profile, destinations] = await Promise.all([loadProfile(supabase, userId), loadDestinations(supabase)]);
    return (
      <>
        <h1 className={ui.h1}>Meals</h1>
        <section className={`${ui.card} flex flex-col gap-1`}>
          <h2 className={ui.h2}>No meal plan yet</h2>
          <p className={ui.muted}>Add your first meal below. Prep steps and groceries come next. Or import a whole week with recipes.</p>
        </section>
        <MealAdd slots={DEFAULT_SLOTS} today={weekdayOf(todayFor(profile))} where="me" destinations={destinations} />
        <Link href="/import" className={ui.buttonQuiet}>
          Import a plan
        </Link>
      </>
    );
  }

  const plan = scopes.find((s) => s.scope_id === params.scope) ?? scopes[0];
  const tab: Tab = TABS.some((t) => t.id === params.tab) ? (params.tab as Tab) : "week";
  const scopeId = plan.scope_id;
  const href = (next: { tab?: Tab; scope?: string }) => {
    const q = new URLSearchParams({ tab: next.tab ?? tab, scope: next.scope ?? scopeId });
    return `/meals?${q}`;
  };

  const [profile, slots, recipes, prep, groceries, guide, people] = await Promise.all([
    loadProfile(supabase, userId),
    supabase.from("meal_slots").select("id, weekday, slot, title, recipe_key, for_users, kcal, protein_g, notes, sort").eq("scope_id", scopeId),
    supabase.from("recipes").select("id, key, title, servings, minutes, ingredients, steps, tags, notes").eq("scope_id", scopeId).order("title"),
    supabase.from("prep_tasks").select("id, title, minutes, day, notes, done_by, done_at").eq("scope_id", scopeId).order("sort"),
    supabase.from("grocery_items").select("id, name, qty, category, notes, checked_by, checked_at").eq("scope_id", scopeId).order("sort"),
    supabase.from("guide_pages").select("id, title, body").eq("scope_id", scopeId).order("sort"),
    supabase.from("profiles").select("id, display_name"),
  ]);
  const names = Object.fromEntries((people.data ?? []).map((p) => [p.id, p.display_name ?? "someone"]));
  const shared = Boolean(plan.group_id);
  const where = plan.group_id ?? "me";

  const today = weekdayOf(todayFor(profile));
  const week = [...WEEKDAYS.slice(WEEKDAYS.indexOf(today)), ...WEEKDAYS.slice(0, WEEKDAYS.indexOf(today))];
  const order = (slot: string) => {
    const i = plan.meal_slots.indexOf(slot);
    return i < 0 ? plan.meal_slots.length : i;
  };
  const recipeKeys = new Set((recipes.data ?? []).map((r) => r.key));

  const pill = (active: boolean) =>
    `flex h-9 shrink-0 items-center rounded-lg px-3 text-sm ${active ? "bg-surface font-medium shadow-sm" : "text-muted"}`;

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className={ui.h1}>Meals</h1>
        <p className={ui.muted}>
          {plan.name}
          {shared ? " · shared" : " · private"}
        </p>
      </div>

      {scopes.length > 1 && (
        <nav className="flex gap-1 overflow-x-auto" aria-label="Meal plan">
          {scopes.map((s) => (
            <Link
              key={s.scope_id}
              href={href({ scope: s.scope_id })}
              aria-current={s.scope_id === scopeId ? "page" : undefined}
              className={`h-9 shrink-0 rounded-full border px-3 text-sm leading-8 ${
                s.scope_id === scopeId ? "border-meals bg-meals-soft text-meals" : "border-border text-muted"
              }`}
            >
              {s.label}
            </Link>
          ))}
        </nav>
      )}

      <nav className="grid grid-cols-4 rounded-xl border border-border bg-background p-0.5" aria-label="Section">
        {TABS.map((t) => (
          <Link key={t.id} href={href({ tab: t.id })} aria-current={t.id === tab ? "page" : undefined} className={`${pill(t.id === tab)} justify-center`}>
            {t.label}
          </Link>
        ))}
      </nav>

      {tab === "week" && (
        <>
          <MealAdd slots={plan.meal_slots} today={today} where={where} />
          {(slots.data ?? []).length === 0 ? (
            <p className={`${ui.card} ${ui.muted}`}>No meals in this plan yet.</p>
          ) : (
            <section className={`${ui.card} flex flex-col divide-y divide-border py-1`}>
              {week.map((day) => {
                const meals = (slots.data ?? [])
                  .filter((s) => s.weekday === day)
                  .sort((a, b) => order(a.slot) - order(b.slot) || a.sort - b.sort);
                return (
                  <details key={day} open={day === today} className="py-2">
                    <summary className="flex h-9 cursor-pointer list-none items-center justify-between gap-3 font-medium">
                      <span className="flex-1">{DAY_LONG[day]}</span>
                      {meals.some((m) => m.kcal !== null) && (
                        <span className="text-xs font-normal tabular-nums text-muted">
                          {Math.round(meals.reduce((s, m) => s + Number(m.kcal ?? 0), 0)).toLocaleString("en-IN")} kcal
                          {meals.some((m) => m.protein_g !== null) && ` · ${Math.round(meals.reduce((s, m) => s + Number(m.protein_g ?? 0), 0))} g`}
                        </span>
                      )}
                      {day === today ? <span className="text-sm text-meals">Today</span> : <span className="text-sm text-muted">{meals.length}</span>}
                    </summary>
                    {meals.length === 0 ? (
                      <p className={ui.muted}>Nothing planned.</p>
                    ) : (
                      <ul className="flex flex-col gap-2 pb-1">
                        {meals.map((m) => (
                          <li key={m.id} className="flex flex-wrap items-start">
                            <div className="flex min-w-0 flex-1 flex-col">
                            <span className="flex justify-between gap-3 text-xs uppercase tracking-wide text-muted">
                              {m.slot}
                              {(m.kcal !== null || m.protein_g !== null) && (
                                <span className="normal-case tracking-normal tabular-nums">
                                  {[m.kcal !== null && `${Math.round(m.kcal)} kcal`, m.protein_g !== null && `${Math.round(m.protein_g)} g protein`].filter(Boolean).join(" · ")}
                                </span>
                              )}
                            </span>
                            <span>
                              {m.recipe_key && recipeKeys.has(m.recipe_key) ? (
                                <a href={`#recipe-${m.recipe_key}`} className="underline decoration-border underline-offset-4">
                                  {m.title}
                                </a>
                              ) : (
                                m.title
                              )}
                              {m.for_users && (
                                <span className="text-muted"> · for {m.for_users.map((id: string) => names[id] ?? "someone").join(", ")}</span>
                              )}
                            </span>
                            {m.notes && <Markdown className="text-sm text-muted">{m.notes}</Markdown>}
                            </div>
                            <MealEdit meal={m} slots={plan.meal_slots} />
                          </li>
                        ))}
                      </ul>
                    )}
                  </details>
                );
              })}
            </section>
          )}

          {(recipes.data ?? []).length > 0 && (
            <section className={`${ui.card} flex flex-col divide-y divide-border py-1`}>
              <h2 className={`${ui.h2} py-2`}>Recipes</h2>
              {(recipes.data ?? []).map((r) => (
                <details key={r.id} id={`recipe-${r.key}`} className="scroll-mt-4 py-2">
                  <summary className="cursor-pointer list-none">
                    <span className="font-medium">{r.title}</span>
                    <span className="text-muted">
                      {[r.servings && ` · serves ${r.servings}`, r.minutes && ` · ${r.minutes} min`].filter(Boolean).join("")}
                    </span>
                  </summary>
                  <div className="mt-2 flex flex-col gap-3 text-sm">
                    {r.ingredients.length > 0 && (
                      <ul className="list-disc space-y-0.5 pl-5">
                        {r.ingredients.map((i: string) => (
                          <li key={i}>{i}</li>
                        ))}
                      </ul>
                    )}
                    {r.steps && <Markdown>{r.steps}</Markdown>}
                    {r.notes && <Markdown className="text-muted">{r.notes}</Markdown>}
                    {r.tags.length > 0 && <p className="text-xs text-muted">{r.tags.join(" · ")}</p>}
                  </div>
                </details>
              ))}
            </section>
          )}
        </>
      )}

      {tab === "prep" && <PrepAdd where={where} />}
      {tab === "prep" &&
        ((prep.data ?? []).length ? (
          <PrepList scopeId={scopeId} tasks={prep.data ?? []} names={names} me={userId} shared={shared} />
        ) : (
          <p className={`${ui.card} ${ui.muted}`}>No prep steps yet.</p>
        ))}

      {tab === "groceries" && <GroceryAdd where={where} />}
      {tab === "groceries" &&
        ((groceries.data ?? []).length ? (
          <GroceryList scopeId={scopeId} items={groceries.data ?? []} names={names} me={userId} shared={shared} />
        ) : (
          <p className={`${ui.card} ${ui.muted}`}>No groceries yet.</p>
        ))}

      {tab === "guide" &&
        ((guide.data ?? []).length ? (
          (guide.data ?? []).map((g) => (
            <details key={g.id} className={ui.card}>
              <summary className="cursor-pointer list-none font-medium">{g.title}</summary>
              <Markdown className="mt-3 text-sm">{g.body}</Markdown>
            </details>
          ))
        ) : (
          <p className={`${ui.card} ${ui.muted}`}>No guide pages in this plan.</p>
        ))}
    </>
  );
}
