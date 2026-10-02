"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signIn, signUp, type AuthState } from "./actions";
import { ui } from "@/components/ui";

export function AuthForm({ mode, next }: { mode: "login" | "signup"; next?: string }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(
    mode === "login" ? signIn : signUp,
    {},
  );
  const otherHref = `${mode === "login" ? "/signup" : "/login"}${next ? `?next=${encodeURIComponent(next)}` : ""}`;

  return (
    <form action={action} className="flex flex-col gap-4">
      {next && <input type="hidden" name="next" value={next} />}

      <label className="flex flex-col gap-1.5">
        <span className={ui.label}>Username</span>
        <input
          name="username"
          className={ui.input}
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required
        />
      </label>

      {mode === "signup" && (
        <label className="flex flex-col gap-1.5">
          <span className={ui.label}>Your name</span>
          <input name="displayName" className={ui.input} autoComplete="nickname" maxLength={40} required />
          <span className={ui.muted}>Shown to people in your spaces.</span>
        </label>
      )}

      <label className="flex flex-col gap-1.5">
        <span className={ui.label}>6-digit PIN</span>
        <input
          name="pin"
          type="password"
          inputMode="numeric"
          pattern="\d{6}"
          maxLength={6}
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          className={ui.input}
          required
        />
      </label>

      {mode === "signup" && (
        <label className="flex flex-col gap-1.5">
          <span className={ui.label}>PIN again</span>
          <input
            name="pin2"
            type="password"
            inputMode="numeric"
            pattern="\d{6}"
            maxLength={6}
            autoComplete="new-password"
            className={ui.input}
            required
          />
        </label>
      )}

      {state.error && (
        <p className={ui.notice} aria-live="polite">
          {state.error}
        </p>
      )}

      <button className={ui.button} disabled={pending}>
        {mode === "login" ? "Sign in" : "Create account"}
      </button>

      <p className={`${ui.muted} text-center`}>
        {mode === "login" ? "New here? " : "Have an account? "}
        <Link href={otherHref} className="font-medium text-accent">
          {mode === "login" ? "Create an account" : "Sign in"}
        </Link>
      </p>
    </form>
  );
}
