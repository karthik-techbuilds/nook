import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ui } from "@/components/ui";
import { emailToUsername } from "@/lib/auth";
import { requireUser } from "@/lib/session";
import { decideConsent } from "./actions";

export const metadata: Metadata = { title: "Connect to Daybook" };

// Supabase's OAuth server sends AI apps that connect (Claude, Gemini, ChatGPT) here. The proxy
// has already sent signed-out visitors to /login and back.
export default async function ConsentPage({ searchParams }: { searchParams: Promise<{ authorization_id?: string; failed?: string }> }) {
  const { authorization_id: id, failed } = await searchParams;
  if (!id) return <p className={ui.notice}>This link is missing its authorization id. Start connecting again from your AI app.</p>;

  const { supabase } = await requireUser();
  const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(id);
  if (error || !data) {
    return <p className={ui.notice}>This request has expired or was already used. Start connecting again from your AI app.</p>;
  }
  // Approved before: Supabase skips the question.
  if (!("authorization_id" in data)) redirect(data.redirect_url);

  const app = data.client.name || "An app";
  const username = emailToUsername(data.user.email);
  return (
    <section className={`${ui.card} flex flex-col gap-4`}>
      <div className="flex flex-col gap-1">
        <h2 className={ui.h2}>Connect {app} to Daybook?</h2>
        {username && <p className={ui.muted}>Signed in as @{username}</p>}
      </div>
      <div className="flex flex-col gap-2 text-sm">
        <p>{app} will be able to:</p>
        <ul className="list-disc pl-5">
          <li>Read your habits, streaks, energy and sleep, and the plans of your spaces</li>
          <li>Import plans into your private plan or a space you&apos;re in</li>
        </ul>
        <p className={ui.muted}>Daybook&apos;s connector never shows housemates&apos; private items, changes your account or ticks habits for you.</p>
      </div>
      {failed && <p className={ui.notice}>That didn&apos;t work. Try again, or start connecting again from your AI app.</p>}
      <div className="flex gap-2">
        <form action={decideConsent.bind(null, id, false)} className="flex-1">
          <button className={`${ui.buttonQuiet} w-full`}>Deny</button>
        </form>
        <form action={decideConsent.bind(null, id, true)} className="flex-1">
          <button className={`${ui.button} w-full`}>Allow</button>
        </form>
      </div>
    </section>
  );
}
