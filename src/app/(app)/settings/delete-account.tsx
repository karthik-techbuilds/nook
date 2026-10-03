"use client";

import { useActionState, useState } from "react";
import { deleteAccount, type DeleteState } from "./actions";
import { ui } from "@/components/ui";

export function DeleteAccount({ username }: { username: string }) {
  const [state, action, pending] = useActionState<DeleteState, FormData>(deleteAccount, {});
  const [typed, setTyped] = useState("");
  return (
    <details className={ui.card}>
      <summary className="flex h-11 cursor-pointer list-none items-center font-medium">Delete my account</summary>
      <form action={action} className="mt-2 flex flex-col gap-3">
        <p className={ui.muted}>
          This deletes your private plans, check-ins, energy and sleep, and your ticks on shared habits. It can&apos;t be undone, so
          export your data first. Shared spaces carry on with the others, and the longest-standing member becomes owner.
        </p>
        <label className="flex flex-col gap-1.5">
          <span className={ui.label}>Type your username, {username}, to confirm</span>
          <input name="confirm" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="none" className={ui.input} />
        </label>
        {state.error && <p className={ui.notice}>{state.error}</p>}
        <button className={`${ui.buttonQuiet} border-notice text-notice`} disabled={pending || typed.trim().replace(/^@/, "").toLowerCase() !== username}>
          {pending ? "Deleting…" : "Delete my account for good"}
        </button>
      </form>
    </details>
  );
}
