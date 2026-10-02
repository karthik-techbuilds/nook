import type { Metadata } from "next";
import Link from "next/link";
import { joinByCode } from "../../spaces/actions";
import { ui } from "@/components/ui";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Join a space" };

export default async function JoinPage({ params }: PageProps<"/join/[code]">) {
  const { code } = await params;
  const { supabase, userId } = await requireUser();

  const { data } = await supabase.rpc("preview_invite", { p_code: code });
  const space = data?.[0];

  if (!space) {
    return (
      <section className={`${ui.card} flex flex-col gap-3`}>
        <h1 className={ui.h2}>This invite isn&apos;t valid</h1>
        <p className={ui.muted}>It may have been replaced with a new link. Ask for a fresh one.</p>
        <Link href="/spaces" className={ui.buttonQuiet}>
          Go to Spaces
        </Link>
      </section>
    );
  }

  const { data: membership } = await supabase
    .from("group_members")
    .select("group_id")
    .eq("group_id", space.group_id)
    .eq("user_id", userId)
    .maybeSingle();

  return (
    <section className={`${ui.card} flex flex-col gap-3`}>
      <h1 className={ui.h2}>Join {space.name}?</h1>
      <p className={ui.muted}>
        {space.member_count} {space.member_count === 1 ? "member" : "members"}. Members share meal plans, groceries and
        any shared goals. Your own habits stay private.
      </p>
      {membership ? (
        <Link href={`/spaces/${space.group_id}`} className={ui.button}>
          You&apos;re already in — open it
        </Link>
      ) : (
        <form action={joinByCode.bind(null, code)}>
          <button className={`${ui.button} w-full`}>Join {space.name}</button>
        </form>
      )}
    </section>
  );
}
