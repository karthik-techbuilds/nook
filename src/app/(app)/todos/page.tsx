import type { Metadata } from "next";
import { ListChecks } from "lucide-react";
import { TodoAdd } from "./todo-add";
import { TodoRow } from "./todo-row";
import { ui } from "@/components/ui";
import { loadProfile, todayFor } from "@/lib/checkins";
import { loadDestinations } from "@/lib/plan/server";
import { requireUser } from "@/lib/session";
import { groupTodos, loadTodos, type Todo } from "@/lib/todos";

export const metadata: Metadata = { title: "To-dos" };

function Group({ title, items, today, tone = "text-muted" }: { title: string; items: Todo[]; today: string; tone?: string }) {
  if (!items.length) return null;
  return (
    <section className="flex flex-col gap-1">
      <h2 className={`px-1 text-sm font-medium ${tone}`}>
        {title} <span className="font-normal text-muted">· {items.length}</span>
      </h2>
      <ul className={`${ui.card} flex flex-col divide-y divide-border py-1`}>
        {items.map((t) => (
          <TodoRow key={t.id} todo={t} today={today} />
        ))}
      </ul>
    </section>
  );
}

export default async function TodosPage() {
  const { supabase, userId } = await requireUser();
  const profile = await loadProfile(supabase, userId);
  const today = todayFor(profile);
  const [todos, destinations] = await Promise.all([loadTodos(supabase, today), loadDestinations(supabase)]);
  const g = groupTodos(todos, today);
  const open = todos.length - g.done.length;

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className={ui.h1}>To-dos</h1>
        <p className={ui.muted}>
          {open ? `${open} open` : "Nothing open"}
          {destinations.length > 1 && " · shared ones show their space"}
        </p>
      </div>

      <section className={ui.card}>
        <TodoAdd destinations={destinations} today={today} />
      </section>

      {open === 0 && g.done.length === 0 ? (
        <section className={`${ui.card} flex flex-col items-center gap-2 py-8 text-center`}>
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-todos-soft text-todos">
            <ListChecks size={24} aria-hidden />
          </span>
          <p className="font-medium">A clear list</p>
          <p className={ui.muted}>One-off things go here: book a check-up, buy a scale. Habits are for what repeats.</p>
        </section>
      ) : (
        <>
          <Group title="Overdue" items={g.overdue} today={today} tone="text-notice" />
          <Group title="Today" items={g.today} today={today} tone="text-todos" />
          <Group title="Anytime" items={g.anytime} today={today} />
          <Group title="Coming up" items={g.later} today={today} />
          {g.done.length > 0 && (
            <details className="flex flex-col gap-1">
              <summary className="flex h-11 cursor-pointer list-none items-center px-1 text-sm font-medium text-muted">
                Done this week · {g.done.length}
              </summary>
              <ul className={`${ui.card} flex flex-col divide-y divide-border py-1`}>
                {g.done.map((t) => (
                  <TodoRow key={t.id} todo={t} today={today} />
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </>
  );
}
