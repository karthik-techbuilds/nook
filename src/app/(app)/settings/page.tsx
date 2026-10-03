import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";
import { Appearance } from "./appearance";
import { DeleteAccount } from "./delete-account";
import { ProfileForm } from "./profile-form";
import { devSwitchUser, signOut } from "../../(auth)/actions";
import { DEV_USERS, devLogin } from "@/lib/dev-login";
import { ui } from "@/components/ui";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const { supabase, userId } = await requireUser();
  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name, username, timezone, day_start_hour")
    .eq("id", userId)
    .single();

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className={ui.h1}>Settings</h1>
        {profile?.username && <p className={ui.muted}>Signed in as @{profile.username}</p>}
      </div>

      <section className={ui.card}>
        <ProfileForm
          profile={profile ?? { display_name: null, timezone: "Asia/Kolkata", day_start_hour: 4 }}
          timezones={Intl.supportedValuesOf("timeZone")}
        />
      </section>

      <Appearance />

      <section className={`${ui.card} flex flex-col gap-3`}>
        <div className="flex flex-col gap-1">
          <h2 className={ui.h2}>Your data</h2>
          <p className={ui.muted}>
            One JSON file with your profile, plans, goals and to-dos, check-ins, energy and sleep, and import history. Shared plans are included, but
            only your own ticks. Each plan inside can be imported again.
          </p>
        </div>
        <a href="/settings/export" download className={`${ui.buttonQuiet} w-full`}>
          <Download size={18} aria-hidden /> Export all my data
        </a>
        <p className={ui.muted}>
          Copy buttons for Claude are on <Link href="/import" className="underline">Import</Link>.
        </p>
      </section>

      {devLogin ? (
        <section className={`${ui.card} flex flex-col gap-3`}>
          <div className="flex flex-col gap-1">
            <h2 className={ui.h2}>Test users (dev only)</h2>
            <p className={ui.muted}>Switch to see the app as the other person, e.g. to test a shared space.</p>
          </div>
          {DEV_USERS.filter((u) => u !== profile?.username).map((u) => (
            <form key={u} action={devSwitchUser.bind(null, u)}>
              <button className={`${ui.buttonQuiet} w-full`}>Switch to @{u}</button>
            </form>
          ))}
        </section>
      ) : (
        <form action={signOut}>
          <button className={`${ui.buttonQuiet} w-full`}>Sign out</button>
        </form>
      )}

      {profile?.username && <DeleteAccount username={profile.username} />}
    </>
  );
}
