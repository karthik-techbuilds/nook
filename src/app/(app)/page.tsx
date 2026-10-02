import Link from "next/link";
import { ui } from "@/components/ui";
import { requireUser } from "@/lib/session";

export default async function TodayPage() {
  const { supabase, userId } = await requireUser();
  const [{ data: profile }, { count: spaceCount }] = await Promise.all([
    supabase.from("profiles").select("display_name, timezone").eq("id", userId).single(),
    supabase.from("group_members").select("group_id", { count: "exact", head: true }).eq("user_id", userId),
  ]);

  const today = new Intl.DateTimeFormat("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: profile?.timezone ?? "Asia/Kolkata",
  }).format(new Date());

  return (
    <>
      <div>
        <p className={ui.muted}>{today}</p>
        <h1 className={ui.h1}>Hi {profile?.display_name ?? "there"}</h1>
      </div>

      <section className={`${ui.card} flex flex-col gap-3`}>
        <div className="flex flex-col gap-1">
          <h2 className={ui.h2}>Check-ins are coming next</h2>
          <p className={ui.muted}>
            Import your plan now and see it on Habits and Meals. Ticking habits off here, with streaks, is the next step
            being built.
          </p>
        </div>
        <Link href="/import" className={ui.button}>
          Import a plan
        </Link>
      </section>

      {!spaceCount && (
        <section className={`${ui.card} flex flex-col gap-3`}>
          <div className="flex flex-col gap-1">
            <h2 className={ui.h2}>Live with someone?</h2>
            <p className={ui.muted}>
              Create a space for your household to share meal plans and groceries. Your own habits stay private.
            </p>
          </div>
          <Link href="/spaces" className={ui.buttonQuiet}>
            Set up a space
          </Link>
        </section>
      )}
    </>
  );
}
