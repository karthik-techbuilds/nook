import type { Metadata } from "next";
import Link from "next/link";
import { ui } from "@/components/ui";
import { DAY_LONG, todayWeekday } from "@/lib/plan/describe";
import { WEEKDAYS } from "@/lib/plan/schema";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Meals" };

// Read-only for now: the week, prep, groceries, recipes and guide pages of
// every scope you can see. Ticking prep and groceries comes in the meals step.
export default async function MealsPage() {
  const { supabase, userId } = await requireUser();
  const [plans, slots, recipes, prep, groceries, guide, profiles, me] = await Promise.all([
    supabase.from("plans").select("scope_id, group_id, name, meal_slots, groups(name)"),
    supabase.from("meal_slots").select("id, scope_id, weekday, slot, title, recipe_key, for_users, notes, sort"),
    supabase.from("recipes").select("id, scope_id, key, title, servings, minutes, ingredients, steps, notes").order("title"),
    supabase.from("prep_tasks").select("id, scope_id, title, minutes, day, notes").order("sort"),
    supabase.from("grocery_items").select("id, scope_id, name, qty, category").order("sort"),
    supabase.from("guide_pages").select("id, scope_id, title, body").order("sort"),
    supabase.from("profiles").select("id, display_name"),
    supabase.from("profiles").select("timezone").eq("id", userId).single(),
  ]);

  const nameOf = new Map((profiles.data ?? []).map((p) => [p.id, p.display_name ?? "someone"]));
  const today = todayWeekday(me.data?.timezone ?? "Asia/Kolkata");
  const week = [...WEEKDAYS.slice(WEEKDAYS.indexOf(today)), ...WEEKDAYS.slice(0, WEEKDAYS.indexOf(today))];
  const inScope = <T extends { scope_id: string }>(rows: T[] | null, scope: string) => (rows ?? []).filter((r) => r.scope_id === scope);

  // Spaces first: the household plan is what most people come here for.
  const scopes = (plans.data ?? [])
    .filter((p) =>
      [slots.data, recipes.data, prep.data, groceries.data, guide.data].some((rows) =>
        (rows ?? []).some((r: { scope_id: string }) => r.scope_id === p.scope_id),
      ),
    )
    .sort((a, b) => Number(!a.group_id) - Number(!b.group_id));

  if (!scopes.length) {
    return (
      <>
        <h1 className={ui.h1}>Meals</h1>
        <section className={`${ui.card} flex flex-col gap-3`}>
          <div className="flex flex-col gap-1">
            <h2 className={ui.h2}>No meal plan yet</h2>
            <p className={ui.muted}>
              Import a week of meals with recipes, a prep list and groceries. Import it into your household space to share it.
            </p>
          </div>
          <Link href="/import" className={ui.button}>
            Import a plan
          </Link>
        </section>
      </>
    );
  }

  return (
    <>
      <h1 className={ui.h1}>Meals</h1>
      {scopes.map((plan) => {
        const space = Array.isArray(plan.groups) ? plan.groups[0] : plan.groups;
        const scopeSlots = inScope(slots.data, plan.scope_id);
        const order = (slot: string) => {
          const i = plan.meal_slots.indexOf(slot);
          return i < 0 ? plan.meal_slots.length : i;
        };
        const scopeRecipes = inScope(recipes.data, plan.scope_id);
        const recipeKeys = new Set(scopeRecipes.map((r) => r.key));
        const scopeGroceries = inScope(groceries.data, plan.scope_id);
        const categories = [...new Set(scopeGroceries.map((g) => g.category ?? "Other"))];
        const scopePrep = inScope(prep.data, plan.scope_id);
        const prepMinutes = scopePrep.reduce((s, t) => s + (t.minutes ?? 0), 0);

        return (
          <div key={plan.scope_id} className="flex flex-col gap-4">
            <p className={`${ui.muted} font-medium`}>
              {plan.group_id ? `${space?.name} (shared)` : "Mine (private)"} · {plan.name}
            </p>

            {scopeSlots.length > 0 && (
              <section className={`${ui.card} flex flex-col divide-y divide-border py-1`}>
                {week.map((day) => {
                  const meals = scopeSlots
                    .filter((s) => s.weekday === day)
                    .sort((a, b) => order(a.slot) - order(b.slot) || a.sort - b.sort);
                  return (
                    <details key={day} open={day === today} className="py-2">
                      <summary className="flex h-9 cursor-pointer list-none items-center justify-between font-medium">
                        {DAY_LONG[day]}
                        {day === today && <span className="text-sm text-accent">Today</span>}
                      </summary>
                      {meals.length === 0 ? (
                        <p className={ui.muted}>Nothing planned.</p>
                      ) : (
                        <ul className="flex flex-col gap-2 pb-1">
                          {meals.map((m) => (
                            <li key={m.id} className="flex flex-col">
                              <span className="text-xs uppercase tracking-wide text-muted">{m.slot}</span>
                              <span>
                                {m.recipe_key && recipeKeys.has(m.recipe_key) ? (
                                  <a href={`#recipe-${plan.scope_id}-${m.recipe_key}`} className="underline decoration-border underline-offset-4">
                                    {m.title}
                                  </a>
                                ) : (
                                  m.title
                                )}
                                {m.for_users && (
                                  <span className="text-muted"> · for {m.for_users.map((id: string) => nameOf.get(id)).join(", ")}</span>
                                )}
                              </span>
                              {m.notes && <span className={`${ui.muted} whitespace-pre-wrap`}>{m.notes}</span>}
                            </li>
                          ))}
                        </ul>
                      )}
                    </details>
                  );
                })}
              </section>
            )}

            {scopePrep.length > 0 && (
              <section className={`${ui.card} flex flex-col gap-2`}>
                <h2 className={ui.h2}>Prep{prepMinutes ? ` · about ${prepMinutes} min` : ""}</h2>
                <ol className="flex list-decimal flex-col gap-1 pl-5">
                  {scopePrep.map((t) => (
                    <li key={t.id}>
                      {t.title}
                      <span className="text-muted">
                        {[t.minutes && ` · ${t.minutes} min`, t.day && ` · ${DAY_LONG[t.day as keyof typeof DAY_LONG]}`].filter(Boolean).join("")}
                      </span>
                      {t.notes && <p className={`${ui.muted} whitespace-pre-wrap`}>{t.notes}</p>}
                    </li>
                  ))}
                </ol>
              </section>
            )}

            {scopeGroceries.length > 0 && (
              <section className={`${ui.card} flex flex-col gap-2`}>
                <h2 className={ui.h2}>Groceries · {scopeGroceries.length}</h2>
                {categories.map((c) => (
                  <div key={c}>
                    <h3 className="text-xs uppercase tracking-wide text-muted">{c}</h3>
                    <ul>
                      {scopeGroceries
                        .filter((g) => (g.category ?? "Other") === c)
                        .map((g) => (
                          <li key={g.id}>
                            {g.name}
                            {g.qty && <span className="text-muted"> · {g.qty}</span>}
                          </li>
                        ))}
                    </ul>
                  </div>
                ))}
              </section>
            )}

            {scopeRecipes.length > 0 && (
              <section className={`${ui.card} flex flex-col divide-y divide-border py-1`}>
                <h2 className={`${ui.h2} py-2`}>Recipes</h2>
                {scopeRecipes.map((r) => (
                  <details key={r.id} id={`recipe-${plan.scope_id}-${r.key}`} className="py-2">
                    <summary className="cursor-pointer list-none">
                      <span className="font-medium">{r.title}</span>
                      <span className="text-muted">
                        {[r.servings && ` · serves ${r.servings}`, r.minutes && ` · ${r.minutes} min`].filter(Boolean).join("")}
                      </span>
                    </summary>
                    <div className="mt-2 flex flex-col gap-2 text-sm">
                      {r.ingredients.length > 0 && (
                        <ul className="list-disc pl-5">
                          {r.ingredients.map((i: string) => (
                            <li key={i}>{i}</li>
                          ))}
                        </ul>
                      )}
                      {r.steps && <p className="whitespace-pre-wrap">{r.steps}</p>}
                      {r.notes && <p className={`${ui.muted} whitespace-pre-wrap`}>{r.notes}</p>}
                    </div>
                  </details>
                ))}
              </section>
            )}

            {inScope(guide.data, plan.scope_id).map((g) => (
              <details key={g.id} className={ui.card}>
                <summary className="cursor-pointer list-none font-medium">{g.title}</summary>
                <p className="mt-2 whitespace-pre-wrap text-sm">{g.body}</p>
              </details>
            ))}
          </div>
        );
      })}
    </>
  );
}
