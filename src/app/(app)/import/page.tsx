import type { Metadata } from "next";
import Link from "next/link";
import { Sparkles } from "lucide-react";
import { ClaudeCard } from "./claude-card";
import { ImportForm } from "./import-form";
import { ui } from "@/components/ui";
import { loadDestinations } from "@/lib/plan/server";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Import a plan" };

type Summary = {
  habits?: { added: number; changed: number; archived: number };
  meals?: number;
  recipes?: number;
  prep?: number;
  groceries?: number;
  guide?: number;
  goals?: number;
  todos?: number;
};

function describe(s: Summary) {
  const parts = [
    s.habits && `habits +${s.habits.added} ~${s.habits.changed} −${s.habits.archived}`,
    s.goals && `${s.goals} goals`,
    s.todos && `${s.todos} to-dos`,
    s.meals !== undefined && `${s.meals} meals`,
    s.recipes && `${s.recipes} recipes`,
    s.prep !== undefined && `${s.prep} prep tasks`,
    s.groceries !== undefined && `${s.groceries} groceries`,
    s.guide && `${s.guide} guide pages`,
  ];
  return parts.filter(Boolean).join(" · ");
}

export default async function ImportPage({ searchParams }: PageProps<"/import">) {
  const { applied } = await searchParams;
  const { supabase } = await requireUser();
  const [destinations, { data: history }] = await Promise.all([
    loadDestinations(supabase),
    supabase
      .from("plan_imports")
      .select("id, name, created_at, summary, group_id, groups(name), importer:profiles!plan_imports_imported_by_fkey(display_name)")
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className={ui.h1}>Import a plan</h1>
        <p className={ui.muted}>
          Paste a plan made with Claude. You&apos;ll see exactly what changes before anything is applied. Format:{" "}
          <span className="font-mono">daybook.plan/v1</span>.
        </p>
      </div>

      {applied && (
        <p className="rounded-xl bg-accent-soft px-3 py-2 text-sm">
          Plan applied. See it on <Link href="/habits" className="font-medium underline">Habits</Link> and{" "}
          <Link href="/meals" className="font-medium underline">Meals</Link>.
        </p>
      )}

      <section className={ui.card}>
        <ImportForm destinations={destinations} />
      </section>

      <Link href="/generate" className={`${ui.buttonQuiet} w-full`}>
        <Sparkles size={18} aria-hidden /> Generate a plan in the app
      </Link>

      <ClaudeCard />

      {history && history.length > 0 && (
        <section className={`${ui.card} flex flex-col gap-1`}>
          <h2 className={`${ui.h2} mb-1`}>History</h2>
          <ul className="flex flex-col divide-y divide-border">
            {history.map((h) => {
              const group = Array.isArray(h.groups) ? h.groups[0] : h.groups;
              const importer = Array.isArray(h.importer) ? h.importer[0] : h.importer;
              return (
                <li key={h.id} className="flex flex-col py-2">
                  <span className="font-medium">{h.name}</span>
                  <span className={ui.muted}>
                    {group ? group.name : "Just me"} · {importer?.display_name ?? "someone"} ·{" "}
                    {new Date(h.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                  </span>
                  <span className={ui.muted}>{describe(h.summary as Summary)}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </>
  );
}
