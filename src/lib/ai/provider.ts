import "server-only";
import { planJsonSchema } from "./plan-json-schema";

// The only file that talks to an AI provider. Switching to Claude later means
// rewriting generatePlanJson() here; callers only see text in, JSON text out.
//
// Gemini API free tier, generateContent with structured JSON output.
// GEMINI_API_KEY stays server-side (never NEXT_PUBLIC_).

const MODEL = process.env.GEMINI_MODEL || "gemini-3.8-flash";
const ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;

export const aiProvider = { name: "Google Gemini", model: MODEL };
export const aiConfigured = () => Boolean(process.env.GEMINI_API_KEY);

export class AiError extends Error {}

const RETRY_DELAY_MS = process.env.NODE_ENV === "test" ? 0 : 2_000;

type GeminiResponse = {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
  error?: { code?: number; message?: string; status?: string };
};

export type GenerateResult = { json: string; inputTokens: number | null; outputTokens: number | null };

export async function generatePlanJson(system: string, prompt: string, fetcher: typeof fetch = fetch): Promise<GenerateResult> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new AiError("Plan generation isn't set up yet (no GEMINI_API_KEY).");

  const request = {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: "application/json",
        responseJsonSchema: planJsonSchema,
        maxOutputTokens: 32_768,
        temperature: 0.7,
      },
    }),
  };
  const deadline = AbortSignal.timeout(110_000);

  let res: Response;
  try {
    res = await fetcher(ENDPOINT, { ...request, signal: deadline });
    // "Overloaded" errors are common on the free tier and usually pass: try once more.
    if (res.status === 500 || res.status === 503) {
      await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
      res = await fetcher(ENDPOINT, { ...request, signal: deadline });
    }
  } catch (e) {
    const name = (e as Error).name;
    throw new AiError(name === "TimeoutError" || name === "AbortError" ? "Gemini took too long. Try again, or plan fewer weeks." : "Couldn't reach Gemini. Check your connection and try again.");
  }

  const body = (await res.json().catch(() => ({}))) as GeminiResponse;
  if (!res.ok) {
    if (res.status === 429) throw new AiError("Gemini's free quota is used up for now. Try again in a minute, or tomorrow.");
    if (res.status === 404) throw new AiError(`The model "${MODEL}" isn't available. Set GEMINI_MODEL to a current Flash model.`);
    if (res.status === 400 || res.status === 403) throw new AiError(`Gemini refused the request: ${body.error?.message ?? res.statusText}`);
    throw new AiError(`Gemini had a problem (${res.status}). Try again in a bit.`);
  }

  if (body.promptFeedback?.blockReason) throw new AiError(`Gemini blocked the request (${body.promptFeedback.blockReason}). Try rewording the notes.`);
  const candidate = body.candidates?.[0];
  const text = (candidate?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? "").join("");
  if (candidate?.finishReason === "MAX_TOKENS") throw new AiError("The plan came out too long. Try fewer weeks or fewer sections.");
  if (!text.trim()) throw new AiError(`Gemini sent back an empty reply${candidate?.finishReason ? ` (${candidate.finishReason})` : ""}. Try again.`);

  return {
    json: text,
    inputTokens: body.usageMetadata?.promptTokenCount ?? null,
    outputTokens: body.usageMetadata?.candidatesTokenCount ?? null,
  };
}
