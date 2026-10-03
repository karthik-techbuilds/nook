"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { getClaudeInstructions, getMyWeek } from "./claude-actions";
import { ui } from "@/components/ui";

// Safari only allows clipboard writes during the tap itself, so the text is
// handed over as a promise that resolves once the server has built it.
async function copyFromServer(load: () => Promise<string>) {
  if (typeof ClipboardItem !== "undefined") {
    const blob = load().then((text) => new Blob([text], { type: "text/plain" }));
    await navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]);
  } else {
    await navigator.clipboard.writeText(await load());
  }
}

function CopyButton({ load, label }: { load: () => Promise<string>; label: string }) {
  const [state, setState] = useState<"idle" | "copying" | "copied" | "failed">("idle");
  async function copy() {
    setState("copying");
    try {
      await copyFromServer(load);
      setState("copied");
      setTimeout(() => setState("idle"), 2000);
    } catch {
      setState("failed");
    }
  }
  return (
    <button type="button" onClick={copy} className={`${ui.buttonQuiet} w-full`} disabled={state === "copying"}>
      {state === "copied" ? <Check size={18} aria-hidden /> : <Copy size={18} aria-hidden />}
      {state === "copied" ? "Copied" : state === "copying" ? "Copying…" : state === "failed" ? "Couldn't copy, try again" : label}
    </button>
  );
}

export function ClaudeCard() {
  return (
    <section className={`${ui.card} flex flex-col gap-3`}>
      <div className="flex flex-col gap-1">
        <h2 className={ui.h2}>Plan with Claude</h2>
        <p className={ui.muted}>
          Paste the instructions into a Claude Project once. Each week, copy your week into a chat in that project, talk it through,
          and paste the plan Claude sends back here.
        </p>
      </div>
      <CopyButton load={getClaudeInstructions} label="Copy instructions for Claude" />
      <CopyButton load={getMyWeek} label="Copy my week for Claude" />
    </section>
  );
}
