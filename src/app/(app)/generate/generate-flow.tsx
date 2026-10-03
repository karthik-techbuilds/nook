"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import { Sparkles } from "lucide-react";
import { generatePlan, requestForClaude, reviewRequest, type ReviewState } from "./actions";
import { ImportForm } from "../import/import-form";
import { CopyButton } from "@/components/copy-button";
import { ui } from "@/components/ui";
import { ACTIVITY, AGE_RANGES, DIETS, GOALS, SECTIONS, SEX } from "@/lib/ai/request";
import type { Generated } from "@/lib/ai/server";
import type { Destination } from "@/lib/plan/server";

type Props = {
  destinations: Destination[];
  configured: boolean;
  provider: string;
  used: number;
  limit: number;
  system: string;
};

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className={ui.label}>{label}</span>
      {children}
      {hint && <span className={ui.muted}>{hint}</span>}
    </label>
  );
}

function Select({ name, options, defaultValue }: { name: string; options: Record<string, string>; defaultValue?: string }) {
  return (
    <select name={name} className={ui.input} defaultValue={defaultValue ?? ""} required>
      {!defaultValue && <option value="" disabled>Choose…</option>}
      {Object.entries(options).map(([value, label]) => (
        <option key={value} value={value}>{label}</option>
      ))}
    </select>
  );
}

function Checks({ name, options, checked = [] }: { name: string; options: Record<string, string>; checked?: string[] }) {
  return (
    <div className="flex flex-wrap gap-2">
      {Object.entries(options).map(([value, label]) => (
        <label key={value} className="flex h-11 items-center gap-2 rounded-xl border border-border px-3 text-sm has-[:checked]:border-accent has-[:checked]:bg-accent-soft">
          <input type="checkbox" name={name} value={value} defaultChecked={checked.includes(value)} className="accent-accent" />
          {label}
        </label>
      ))}
    </div>
  );
}

const text = (name: string, placeholder: string) => (
  <textarea name={name} rows={2} maxLength={600} placeholder={placeholder} className={`${ui.input} h-auto py-2`} />
);

export function GenerateFlow({ destinations, configured, provider, used, limit, system }: Props) {
  const formRef = useRef<HTMLFormElement>(null);
  const [review, reviewAction, reviewing] = useActionState<ReviewState, FormData>(reviewRequest, { status: "idle" });
  // Editing after a review hides it, so what you send is always what you saw.
  const [stale, setStale] = useState(false);
  const [result, setResult] = useState<Generated | null>(null);
  const [generating, startGenerating] = useTransition();

  const formData = () => new FormData(formRef.current!);
  const left = Math.max(0, limit - used);
  const showReview = !stale && !reviewing && review.status === "ready";

  // A generated plan (or one that failed the checks) goes to the import form.
  // The form below stays mounted but hidden, so "Back" keeps every answer.
  const handedOver = result && (result.ok || result.planText) ? result : null;

  return (
    <>
      {handedOver && (
        <>
          {handedOver.ok ? (
            <p className="rounded-xl bg-accent-soft px-3 py-2 text-sm">Plan generated. Check it below, then apply it like any import.</p>
          ) : (
            <p className={ui.notice}>{handedOver.error} Check it below to see what&apos;s wrong, or copy the errors for Claude.</p>
          )}
          {handedOver.ok && handedOver.warnings.length > 0 && (
            <section className={`${ui.notice} flex flex-col gap-1`}>
              <p className="font-medium">Before you use it</p>
              <ul className="list-disc pl-5">{handedOver.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
            </section>
          )}
          <p className={ui.muted}>This isn&apos;t medical advice. If you have a medical condition, check the plan with your doctor.</p>
          <section className={ui.card}>
            <ImportForm
              destinations={destinations}
              initialText={handedOver.planText}
              initialDestination={handedOver.destination?.id}
            />
          </section>
          <button type="button" className={ui.buttonQuiet} onClick={() => setResult(null)}>Back to the form</button>
        </>
      )}
      <form ref={formRef} action={reviewAction} onSubmit={() => setStale(false)} onChange={() => setStale(true)} hidden={Boolean(handedOver)} className="flex flex-col gap-4">
        <section className={`${ui.card} flex flex-col gap-4`}>
          <h2 className={ui.h2}>The plan</h2>
          <Field label="Goal"><Select name="goal" options={GOALS} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Weeks"><input name="weeks" type="number" min={1} max={12} defaultValue={4} className={ui.input} required /></Field>
            <Field label="People eating"><input name="people" type="number" min={1} max={12} defaultValue={1} className={ui.input} required /></Field>
          </div>
          <Field label="Plan these"><Checks name="sections" options={SECTIONS} checked={["habits", "meals"]} /></Field>
          <label className="flex min-h-11 items-start gap-3 text-sm">
            <input type="checkbox" name="keepHabits" defaultChecked className="mt-1 accent-accent" />
            <span>
              Keep my current habits and only add new ones
              <span className="block text-muted">Their names are sent so the plan doesn&apos;t repeat them. Untick to replace them.</span>
            </span>
          </label>
          <Field label="Goes into">
            <select name="destination" className={ui.input} defaultValue="me">
              {destinations.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
            </select>
          </Field>
        </section>

        <section className={`${ui.card} flex flex-col gap-4`}>
          <div className="flex flex-col gap-1">
            <h2 className={ui.h2}>About you</h2>
            <p className={ui.muted}>Only these answers are sent. No name, username, location or past check-ins.</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Age"><Select name="ageRange" options={Object.fromEntries(AGE_RANGES.map((a) => [a, a]))} /></Field>
            <Field label="Sex"><Select name="sex" options={SEX} defaultValue="unsaid" /></Field>
            <Field label="Height (cm)"><input name="heightCm" type="number" inputMode="decimal" min={120} max={230} className={ui.input} required /></Field>
            <Field label="Weight (kg)"><input name="weightKg" type="number" inputMode="decimal" step="0.1" min={30} max={250} className={ui.input} required /></Field>
            <Field label="Target weight (kg)"><input name="targetWeightKg" type="number" inputMode="decimal" step="0.1" min={30} max={250} placeholder="Optional" className={ui.input} /></Field>
            <Field label="Exercise days a week"><input name="exerciseDays" type="number" min={0} max={7} defaultValue={3} className={ui.input} required /></Field>
          </div>
          <Field label="Activity"><Select name="activity" options={ACTIVITY} /></Field>
          <Field label="Diet"><Checks name="diets" options={Object.fromEntries(DIETS.map((d) => [d, d]))} /></Field>
          <Field label="Other diet rules">{text("dietNotes", "e.g. no mushrooms, South Indian food, high protein")}</Field>
          <Field label="Equipment and kitchen">{text("equipment", "e.g. gym membership, pool, Instant Pot, no oven")}</Field>
          <Field label="Injuries or conditions" hint="The plan works around these. See a doctor about any medical condition.">
            {text("injuries", "e.g. sore left knee, thyroid")}
          </Field>
          <Field label="Anything else">{text("notes", "e.g. office canteen for lunch on weekdays")}</Field>
        </section>

        <button className={ui.button} disabled={reviewing}>{reviewing ? "Preparing…" : "Review what will be sent"}</button>

        {!stale && !reviewing && review.status === "invalid" && (
          <section className={`${ui.notice} flex flex-col gap-1`} aria-live="polite">
            <p className="font-medium">Fix these first:</p>
            <ul className="list-disc pl-5">{review.errors.map((e) => <li key={e}>{e}</li>)}</ul>
          </section>
        )}

        {showReview && (
          <section className={`${ui.card} flex flex-col gap-3`} aria-live="polite">
            <div className="flex flex-col gap-1">
              <h2 className={ui.h2}>What will be sent</h2>
              <p className={ui.muted}>To {provider}, for a plan going into {review.destinationLabel}.</p>
            </div>
            <pre className="max-h-80 overflow-auto whitespace-pre-wrap rounded-xl bg-background p-3 text-sm">{review.prompt}</pre>
            <details className="text-sm">
              <summary className="cursor-pointer text-muted">Also sent: the plan format and safety rules (the same for everyone)</summary>
              <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap rounded-xl bg-background p-3 text-xs">{system}</pre>
            </details>
            {review.warnings.length > 0 && (
              <ul className={`${ui.notice} list-disc pl-8`}>{review.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
            )}
            <p className={ui.muted}>
              Uses Google&apos;s free tier: Google may keep free-tier requests and have people review them to improve its products, so
              don&apos;t add anything private. The plan isn&apos;t medical advice.
            </p>

            {!configured ? (
              <p className={ui.notice}>Generating in the app isn&apos;t switched on yet (no Gemini API key). You can still copy the request into Claude.</p>
            ) : left === 0 ? (
              <p className={ui.notice}>You&apos;ve used all {limit} plans for the last 24 hours. Try again tomorrow, or copy the request into Claude.</p>
            ) : null}
            {result && !result.ok && <p className={ui.notice}>{result.error}</p>}

            <button
              type="button"
              className={ui.button}
              disabled={!configured || left === 0 || generating}
              onClick={() => startGenerating(async () => setResult(await generatePlan(formData())))}
            >
              <Sparkles size={18} aria-hidden />
              {generating ? "Generating… this can take a minute" : `Generate plan (${left} of ${limit} left today)`}
            </button>
            <CopyButton load={() => requestForClaude(formData())} label="Copy request for Claude instead" />
          </section>
        )}
      </form>
    </>
  );
}
