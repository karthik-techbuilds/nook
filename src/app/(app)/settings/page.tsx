import type { Metadata } from "next";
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
    </>
  );
}
