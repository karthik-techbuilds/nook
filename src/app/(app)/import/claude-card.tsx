"use client";

import { getClaudeInstructions, getMyWeek } from "./claude-actions";
import { CopyButton } from "@/components/copy-button";
import { ui } from "@/components/ui";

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
