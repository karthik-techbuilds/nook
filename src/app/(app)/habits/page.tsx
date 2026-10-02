import type { Metadata } from "next";
import { ui } from "@/components/ui";

export const metadata: Metadata = { title: "Habits" };

export default function HabitsPage() {
  return (
    <>
      <h1 className={ui.h1}>Habits</h1>
      <section className={`${ui.card} flex flex-col gap-2`}>
        <h2 className={ui.h2}>No habits yet</h2>
        <p className={ui.muted}>
          Streaks, best runs and the last 8 weeks for each habit will show here once a plan is imported.
        </p>
      </section>
    </>
  );
}
