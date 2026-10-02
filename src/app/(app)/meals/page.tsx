import type { Metadata } from "next";
import { ui } from "@/components/ui";

export const metadata: Metadata = { title: "Meals" };

export default function MealsPage() {
  return (
    <>
      <h1 className={ui.h1}>Meals</h1>
      <section className={`${ui.card} flex flex-col gap-2`}>
        <h2 className={ui.h2}>No meal plan yet</h2>
        <p className={ui.muted}>
          The week&apos;s meals, prep checklist and shared grocery list will live here, filled in from an imported
          plan.
        </p>
      </section>
    </>
  );
}
