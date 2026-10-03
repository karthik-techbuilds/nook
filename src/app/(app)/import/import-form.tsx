"use client";

import { useActionState, useState } from "react";
import { Check, Copy, FileUp } from "lucide-react";
import { importPlan, type ImportState } from "./actions";
import { PreviewCard } from "./preview-card";
import type { Destination } from "@/lib/plan/server";
import { ui } from "@/components/ui";

// `initialText` / `initialDestination`: a generated plan, handed over for the usual check and preview.
export function ImportForm({
  destinations,
  initialText = "",
  initialDestination = "me",
}: {
  destinations: Destination[];
  initialText?: string;
  initialDestination?: string;
}) {
  const [state, action, pending] = useActionState<ImportState, FormData>(importPlan, { status: "idle" });
  const [text, setText] = useState(initialText);
  // Editing after a check hides the preview, so you never apply something you didn't review.
  const [stale, setStale] = useState(false);
  const [copied, setCopied] = useState(false);

  async function loadFile(file: File | undefined) {
    if (!file) return;
    setText(await file.text());
    setStale(true);
  }

  async function copyErrors(errors: string[]) {
    await navigator.clipboard.writeText(
      `The Daybook app couldn't import that plan. Please fix these problems and send the full corrected JSON again:\n\n${errors
        .map((e) => `- ${e}`)
        .join("\n")}`,
    );
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const showResult = !stale && !pending;

  return (
    <form action={action} onSubmit={() => setStale(false)} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1.5">
        <span className={ui.label}>Plan</span>
        <textarea
          name="plan"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setStale(true);
          }}
          rows={10}
          placeholder="Paste the plan from Claude here. A reply with text around the JSON is fine."
          className={`${ui.input} h-auto py-2 font-mono text-sm`}
          spellCheck={false}
        />
      </label>

      <label className={`${ui.buttonQuiet} cursor-pointer`}>
        <FileUp size={18} aria-hidden /> Or choose a .json file
        <input type="file" accept=".json,application/json,text/plain" className="sr-only" onChange={(e) => loadFile(e.target.files?.[0])} />
      </label>

      <label className="flex flex-col gap-1.5">
        <span className={ui.label}>Import into</span>
        <select name="destination" className={ui.input} onChange={() => setStale(true)} defaultValue={initialDestination}>
          {destinations.map((d) => (
            <option key={d.id} value={d.id}>
              {d.label}
            </option>
          ))}
        </select>
      </label>

      <button name="intent" value="check" className={ui.buttonQuiet} disabled={pending || !text.trim()}>
        {pending ? "Checking…" : "Check plan"}
      </button>

      {showResult && state.status === "invalid" && (
        <section className={`${ui.notice} flex flex-col gap-2`} aria-live="polite">
          <p className="font-medium">Not imported. Fix these first:</p>
          <ul className="list-disc pl-5">
            {state.errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
          <button type="button" onClick={() => copyErrors(state.errors)} className="flex h-11 items-center gap-2 self-start font-medium underline">
            {copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
            {copied ? "Copied" : "Copy errors for Claude"}
          </button>
        </section>
      )}

      {showResult && state.status === "ready" && (
        <>
          <PreviewCard preview={state.preview} planName={state.planName} destinationLabel={state.destinationLabel} />
          <button name="intent" value="apply" className={ui.button}>
            Apply plan
          </button>
        </>
      )}
    </form>
  );
}
