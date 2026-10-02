"use client";

import { useActionState, useState } from "react";
import { Check, Share2 } from "lucide-react";
import { createSpace, joinSpace, type FormState } from "./actions";
import { ui } from "@/components/ui";

export function CreateSpaceForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(createSpace, {});
  return (
    <form action={action} className="flex flex-col gap-2">
      <label className="flex flex-col gap-1.5">
        <span className={ui.label}>New space</span>
        <input name="name" placeholder="e.g. Home" maxLength={60} className={ui.input} required />
      </label>
      {state.error && <p className={ui.notice}>{state.error}</p>}
      <button className={ui.button} disabled={pending}>
        Create
      </button>
    </form>
  );
}

export function JoinSpaceForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(joinSpace, {});
  return (
    <form action={action} className="flex flex-col gap-2">
      <label className="flex flex-col gap-1.5">
        <span className={ui.label}>Join with an invite</span>
        <input
          name="code"
          placeholder="Invite code or link"
          autoCapitalize="none"
          autoCorrect="off"
          className={ui.input}
          required
        />
      </label>
      {state.error && <p className={ui.notice}>{state.error}</p>}
      <button className={ui.buttonQuiet} disabled={pending}>
        Join
      </button>
    </form>
  );
}

// Uses the phone's share sheet (WhatsApp etc.) when there is one, else copies the link.
export function ShareInvite({ code, spaceName }: { code: string; spaceName: string }) {
  const [copied, setCopied] = useState(false);

  async function share() {
    const url = `${window.location.origin}/join/${code}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: `Join ${spaceName} on Daybook`, url });
        return;
      } catch {
        // Cancelled or unsupported: fall through to copying.
      }
    }
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <button type="button" onClick={share} className={ui.button}>
      {copied ? <Check size={18} aria-hidden /> : <Share2 size={18} aria-hidden />}
      {copied ? "Link copied" : "Share invite link"}
    </button>
  );
}
