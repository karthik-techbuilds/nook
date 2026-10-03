import type { Preview } from "@/lib/plan/preview";
import { ui } from "@/components/ui";

const list = (items: string[]) => items.join(", ");

function Row({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 py-2">
      <span className="font-medium">{title}</span>
      <div className={`${ui.muted} flex flex-col gap-0.5`}>{children}</div>
    </div>
  );
}

// What applying the plan will change, in plain words.
export function PreviewCard({ preview: p, planName, destinationLabel }: { preview: Preview; planName: string; destinationLabel: string }) {
  const h = p.habits;
  return (
    <section className={`${ui.card} flex flex-col`} aria-live="polite">
      <h2 className={ui.h2}>{planName}</h2>
      <p className={ui.muted}>Into: {destinationLabel}</p>

      <div className="mt-2 flex flex-col divide-y divide-border">
        {(p.plan.startsOn || p.plan.phases || p.plan.targets) && (
          <Row title="Plan">
            {p.plan.startsOn && <span>Starts {new Date(p.plan.startsOn).toDateString()}</span>}
            {p.plan.phases ? <span>{p.plan.phases} phases</span> : null}
            {p.plan.targets && <span>Targets updated</span>}
          </Row>
        )}

        {h && (
          <Row title="Habits">
            {h.added.length > 0 && <span>New: {list(h.added)}</span>}
            {h.changed.map((c) => (
              <span key={c.name}>
                Changed: {c.name} ({c.fields.join(", ")})
              </span>
            ))}
            {h.restored.length > 0 && <span>Back from archive, with their history: {list(h.restored)}</span>}
            {h.archived.length > 0 && <span>Archived (history kept): {list(h.archived)}</span>}
            {h.unchanged > 0 && <span>{h.unchanged} unchanged</span>}
          </Row>
        )}

        {p.goals && (
          <Row title="Goals">
            {p.goals.added.length > 0 && <span>New: {list(p.goals.added)}</span>}
            {p.goals.updated.length > 0 && <span>Updated: {list(p.goals.updated)}</span>}
            {p.goals.achieved.length > 0 && <span>Marked achieved: {list(p.goals.achieved)}</span>}
            {p.goals.reopened.length > 0 && <span>Reopened: {list(p.goals.reopened)}</span>}
          </Row>
        )}

        {p.todos && (
          <Row title="To-dos">
            {p.todos.added.length > 0 && <span>Adds: {list(p.todos.added)}</span>}
            {p.todos.alreadyOpen > 0 && <span>{p.todos.alreadyOpen} already on your list, left as they are</span>}
          </Row>
        )}

        {p.meals && (
          <Row title="Meals">
            <span>
              {p.meals.before ? `Replaces the current week (${p.meals.before} meals) with ` : "A week of "}
              {p.meals.after} meals
            </span>
          </Row>
        )}

        {p.recipes && (
          <Row title="Recipes">
            {p.recipes.added.length > 0 && <span>New: {list(p.recipes.added)}</span>}
            {p.recipes.updated.length > 0 && <span>Updated: {list(p.recipes.updated)}</span>}
          </Row>
        )}

        {p.prep && (
          <Row title="Prep">
            <span>
              {p.prep.after} tasks{p.prep.minutes ? `, about ${p.prep.minutes} min` : ""}
              {p.prep.before ? ` (replaces ${p.prep.before})` : ""}
            </span>
          </Row>
        )}

        {p.groceries && (
          <Row title="Groceries">
            <span>
              {p.groceries.after} items{p.groceries.before ? ` (replaces the current list of ${p.groceries.before})` : ""}
            </span>
          </Row>
        )}

        {p.guide && (
          <Row title="Guide pages">
            {p.guide.added.length > 0 && <span>New: {list(p.guide.added)}</span>}
            {p.guide.updated.length > 0 && <span>Updated: {list(p.guide.updated)}</span>}
          </Row>
        )}
      </div>

      {p.warnings.length > 0 && (
        <div className={`${ui.notice} mt-2 flex flex-col gap-1`}>
          {p.warnings.map((w) => (
            <span key={w}>{w}</span>
          ))}
        </div>
      )}
    </section>
  );
}
