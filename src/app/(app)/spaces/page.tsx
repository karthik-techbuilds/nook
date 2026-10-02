import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { CreateSpaceForm, JoinSpaceForm } from "./forms";
import { ui } from "@/components/ui";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Spaces" };

export default async function SpacesPage() {
  const { supabase } = await requireUser();
  const { data: spaces } = await supabase
    .from("groups")
    .select("id, name, group_members(count)")
    .order("created_at");

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className={ui.h1}>Spaces</h1>
        <p className={ui.muted}>
          A space is who you share with: your household for meals and groceries, or a friend for a shared goal. Your
          own habits stay private.
        </p>
      </div>

      {spaces && spaces.length > 0 && (
        <ul className={`${ui.card} flex flex-col divide-y divide-border p-0`}>
          {spaces.map((s) => {
            const members = s.group_members[0]?.count ?? 0;
            return (
              <li key={s.id}>
                <Link href={`/spaces/${s.id}`} className="flex min-h-14 items-center justify-between px-4 py-3">
                  <span className="flex flex-col">
                    <span className="font-medium">{s.name}</span>
                    <span className={ui.muted}>
                      {members} {members === 1 ? "member" : "members"}
                    </span>
                  </span>
                  <ChevronRight size={18} className="text-muted" aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      <section className={ui.card}>
        <CreateSpaceForm />
      </section>
      <section className={ui.card}>
        <JoinSpaceForm />
      </section>
    </>
  );
}
