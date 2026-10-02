import type { z } from "zod";
import { planSchema, type Plan } from "./schema";

export type ParseResult = { ok: true; plan: Plan; raw: unknown } | { ok: false; errors: string[] };

// Pasted Claude replies often wrap the JSON in a ```json fence or a sentence
// before and after. Take the outermost {...}.
export function extractJson(text: string): string {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced ? fenced[1] : text;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  return start >= 0 && end > start ? body.slice(start, end + 1) : body.trim();
}

export function parsePlanText(text: string): ParseResult {
  if (!text.trim()) return { ok: false, errors: ["Paste a plan or choose a .json file."] };

  let raw: unknown;
  try {
    raw = JSON.parse(extractJson(text));
  } catch (e) {
    return { ok: false, errors: [`This isn't valid JSON: ${(e as Error).message}`] };
  }

  const result = planSchema.safeParse(raw, { reportInput: true });
  if (!result.success) return { ok: false, errors: formatIssues(result.error.issues, raw) };
  return { ok: true, plan: result.data, raw };
}

// Turns ["habits", 2, "schedule"] into `habits › "gym" › schedule`, using an
// item's key/title/name when it has one, so errors point at something recognisable.
export function formatIssues(issues: z.core.$ZodIssue[], raw: unknown): string[] {
  return issues.map((issue) => {
    const parts: string[] = [];
    let node: unknown = raw;
    for (const segment of issue.path) {
      node = node && typeof node === "object" ? (node as Record<PropertyKey, unknown>)[segment] : undefined;
      if (typeof segment === "number") {
        const item = node as Record<string, unknown> | undefined;
        const label = item?.key ?? item?.title ?? item?.name;
        parts.push(typeof label === "string" ? `"${label}"` : `#${segment + 1}`);
      } else {
        parts.push(String(segment));
      }
    }
    const where = parts.length ? parts.join(" › ") : "file";
    const message =
      issue.code === "invalid_type" && issue.input === undefined ? "is missing" : issue.message;
    return `${where}: ${message}`;
  });
}
