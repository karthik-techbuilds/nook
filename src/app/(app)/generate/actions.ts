"use server";

import { AiError } from "@/lib/ai/provider";
import { readForm } from "@/lib/ai/request";
import { buildRequest, generate, systemInstruction, type Generated } from "@/lib/ai/server";
import { requireUser } from "@/lib/session";

export type ReviewState =
  | { status: "idle" }
  | { status: "invalid"; errors: string[] }
  | { status: "ready"; prompt: string; warnings: string[]; destinationLabel: string };

const formErrors = (issues: { message: string }[]) => [...new Set(issues.map((i) => i.message))];

// Step 1: show exactly what would be sent. Nothing leaves the app here.
export async function reviewRequest(_: ReviewState, fd: FormData): Promise<ReviewState> {
  const form = readForm(fd);
  if (!form.success) return { status: "invalid", errors: formErrors(form.error.issues) };
  const { supabase, userId } = await requireUser();
  try {
    const built = await buildRequest(supabase, userId, form.data);
    return { status: "ready", prompt: built.prompt, warnings: built.warnings, destinationLabel: built.destination.label };
  } catch (e) {
    if (e instanceof AiError) return { status: "invalid", errors: [e.message] };
    throw e;
  }
}

// Step 2: send it. The request is rebuilt from the form, never taken from the browser.
export async function generatePlan(fd: FormData): Promise<Generated> {
  const form = readForm(fd);
  if (!form.success) return { ok: false, error: formErrors(form.error.issues).join(" ") };
  const { supabase, userId } = await requireUser();
  return generate(supabase, userId, form.data);
}

// The same request as text for a Claude chat: works without a Gemini key.
export async function requestForClaude(fd: FormData): Promise<string> {
  const form = readForm(fd);
  if (!form.success) return `Please fix the form first: ${formErrors(form.error.issues).join(" ")}`;
  const { supabase, userId } = await requireUser();
  const [{ prompt }, system] = await Promise.all([buildRequest(supabase, userId, form.data), systemInstruction()]);
  return `${prompt}\n\n---\n\n${system}\n`;
}
