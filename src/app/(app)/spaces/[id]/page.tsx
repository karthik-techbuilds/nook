import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { leaveSpace, removeMember, resetInvite } from "../actions";
import { ShareInvite } from "../forms";
import { ui } from "@/components/ui";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Space" };

export default async function SpacePage({ params }: PageProps<"/spaces/[id]">) {
  const { id } = await params;
  const { supabase, userId } = await requireUser();

  // RLS returns nothing unless you're a member.
  const { data: space } = await supabase
    .from("groups")
    .select("id, name, invite_code, group_members(user_id, role, joined_at, profiles(display_name, username))")
    .eq("id", id)
    .maybeSingle();
  if (!space) notFound();

  const members = [...space.group_members].sort((a, b) => a.joined_at.localeCompare(b.joined_at));
  const isOwner = members.some((m) => m.user_id === userId && m.role === "owner");
  const others = members.length - 1;

  return (
    <>
      <Link href="/spaces" className={`${ui.muted} -ml-1 flex items-center gap-1`}>
        <ChevronLeft size={16} aria-hidden /> Spaces
      </Link>
      <h1 className={ui.h1}>{space.name}</h1>

      <section className={`${ui.card} flex flex-col gap-3`}>
        <h2 className={ui.h2}>Invite</h2>
        <p className={ui.muted}>
          Anyone with the link can join. Code: <span className="font-mono text-foreground">{space.invite_code}</span>
        </p>
        <ShareInvite code={space.invite_code} spaceName={space.name} />
        {isOwner && (
          <form action={resetInvite.bind(null, space.id)}>
            <button className={`${ui.buttonQuiet} w-full`}>Make a new link (old one stops working)</button>
          </form>
        )}
      </section>

      <section className={`${ui.card} flex flex-col gap-1`}>
        <h2 className={`${ui.h2} mb-1`}>Members</h2>
        <ul className="flex flex-col divide-y divide-border">
          {members.map((m) => {
            const profile = Array.isArray(m.profiles) ? m.profiles[0] : m.profiles;
            return (
              <li key={m.user_id} className="flex min-h-14 items-center justify-between gap-3 py-2">
                <span className="flex flex-col">
                  <span className="font-medium">
                    {profile?.display_name ?? "Unnamed"}
                    {m.user_id === userId && <span className="text-muted font-normal"> (you)</span>}
                  </span>
                  <span className={ui.muted}>
                    {profile?.username ? `@${profile.username}` : ""}
                    {m.role === "owner" ? " · owner" : ""}
                  </span>
                </span>
                {isOwner && m.user_id !== userId && (
                  <form action={removeMember.bind(null, space.id, m.user_id)}>
                    <button className="h-11 px-2 text-sm text-muted underline">Remove</button>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <form action={leaveSpace.bind(null, space.id)} className="flex flex-col gap-2">
        <button className={ui.buttonQuiet}>Leave this space</button>
        <p className={`${ui.muted} text-center`}>
          {others === 0
            ? "You're the only member, so leaving deletes the space."
            : isOwner && members.filter((m) => m.role === "owner").length === 1
              ? "Ownership passes to the longest-standing member."
              : "Shared plans stay with the space."}
        </p>
      </form>
    </>
  );
}
