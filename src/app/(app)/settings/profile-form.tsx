"use client";

import { useActionState } from "react";
import { saveProfile, type SettingsState } from "./actions";
import { ui } from "@/components/ui";

type Profile = { display_name: string | null; timezone: string; day_start_hour: number };

const hourLabel = (h: number) => (h === 0 ? "Midnight" : h === 12 ? "Noon" : `${h}am`);

export function ProfileForm({ profile, timezones }: { profile: Profile; timezones: string[] }) {
  const [state, action, pending] = useActionState<SettingsState, FormData>(saveProfile, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1.5">
        <span className={ui.label}>Your name</span>
        <input name="displayName" defaultValue={profile.display_name ?? ""} maxLength={40} className={ui.input} required />
      </label>

      <label className="flex flex-col gap-1.5">
        <span className={ui.label}>Timezone</span>
        <select name="timezone" defaultValue={profile.timezone} className={ui.input}>
          {timezones.map((tz) => (
            <option key={tz} value={tz}>
              {tz.replaceAll("_", " ")}
            </option>
          ))}
        </select>
      </label>

      <label className="flex flex-col gap-1.5">
        <span className={ui.label}>Your day starts at</span>
        <select name="dayStartHour" defaultValue={profile.day_start_hour} className={ui.input}>
          {Array.from({ length: 13 }, (_, h) => (
            <option key={h} value={h}>
              {hourLabel(h)}
            </option>
          ))}
        </select>
        <span className={ui.muted}>Ticks before this time count for the day before, so late nights land right.</span>
      </label>

      {state.error && <p className={ui.notice}>{state.error}</p>}
      {state.saved && !pending && <p className={`${ui.muted} text-accent`}>Saved.</p>}
      <button className={ui.button} disabled={pending}>
        Save
      </button>
    </form>
  );
}
