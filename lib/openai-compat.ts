/**
 * Extra free capacity: OpenAI-compatible providers with free tiers, tried after
 * OpenRouter (and Gemini, when configured) have failed or hit their daily caps.
 *
 *   Groq      GROQ_API_KEY       https://console.groq.com/keys
 *   Cerebras  CEREBRAS_API_KEY   https://cloud.cerebras.ai
 *
 * Each is enabled only when its key is set. Free model line-ups change often,
 * so each provider's default list is checked against its live /models list
 * (cached for an hour); <NAME>_MODELS overrides the list (comma-separated ids).
 * Text only: prompts carrying images or files are left to the vision chains.
 */
import type { ChatArgs, ChatResult, Message } from "./openrouter";

type CompatProvider = {
  name: string;
  base: string;
  keyEnv: string;
  modelsEnv: string;
  /** Preferred models, best first (checked against the live list). */
  defaults: string[];
};

export const COMPAT_PROVIDERS: CompatProvider[] = [
  {
    name: "groq",
    base: "https://api.groq.com/openai/v1",
    keyEnv: "GROQ_API_KEY",
    modelsEnv: "GROQ_MODELS",
    defaults: ["openai/gpt-oss-120b", "llama-3.3-70b-versatile", "minimaxai/minimax-m2.7", "qwen/qwen3.8-27b"],
  },
  {
    name: "cerebras",
    base: "https://api.cerebras.ai/v1",
    keyEnv: "CEREBRAS_API_KEY",
    modelsEnv: "CEREBRAS_MODELS",
    defaults: ["gpt-oss-120b", "qwen-3.8-27b"],
  },
];

const key = (p: CompatProvider) => process.env[p.keyEnv]?.trim() || "";

/** Providers with a key set, by name (for /api/health; never the keys). */
export function configuredCompatProviders(): string[] {
  return COMPAT_PROVIDERS.filter((p) => key(p)).map((p) => p.name);
}

export function hasCompatProviders(): boolean {
  return configuredCompatProviders().length > 0;
}

const live = new Map<string, { at: number; ids: Set<string> | null }>();

/** The provider's model ids right now, or null when the list could not be read. */
async function liveIds(p: CompatProvider): Promise<Set<string> | null> {
  const hit = live.get(p.name);
  if (hit && Date.now() - hit.at < 3_600_000) return hit.ids;
  let ids: Set<string> | null = null;
  try {
    const res = await fetch(p.base + "/models", { headers: { Authorization: "Bearer " + key(p) }, signal: AbortSignal.timeout(5000) });
    if (res.ok) {
      const json: any = await res.json();
      ids = new Set((json.data ?? []).map((m: any) => String(m.id)));
    }
  } catch {
    /* unknown: use the configured list as is */
  }
  live.set(p.name, { at: Date.now(), ids });
  return ids;
}

/** Models to try on one provider, best first. */
export async function modelsFor(p: CompatProvider): Promise<string[]> {
  const override = process.env[p.modelsEnv]?.split(",").map((s) => s.trim()).filter(Boolean);
  if (override?.length) return override;
  const ids = await liveIds(p);
  if (!ids) return p.defaults;
  const preferred = p.defaults.filter((id) => ids.has(id));
  if (preferred.length) return preferred;
  // None of the defaults is listed any more: take the larger-looking chat models on offer.
  return [...ids].filter((id) => !/whisper|guard|safeguard|tts|orpheus|embed|\b(1b|3b|8b)\b|-8b-|instant/i.test(id)).slice(0, 3);
}

function textOnly(messages: Message[]): boolean {
  return messages.every((m) => typeof m.content === "string" || m.content.every((p) => p.type === "text"));
}

/** Flatten text parts into plain strings: every OpenAI-compatible endpoint accepts that. */
function plain(messages: Message[]) {
  return messages.map((m) => ({
    role: m.role,
    content: typeof m.content === "string" ? m.content : m.content.map((p) => (p.type === "text" ? p.text : "")).join("\n"),
  }));
}

export class CompatError extends Error {
  constructor(message: string, readonly attempts: { model: string; error: string }[]) {
    super(message);
    this.name = "CompatError";
  }
}

/** Walk every configured provider's models until one answers acceptably. */
export async function chatCompat(input: ChatArgs): Promise<ChatResult> {
  const attempts: { model: string; error: string }[] = [];
  if (!textOnly(input.messages)) throw new CompatError("Extra providers are text-only; this prompt carries images or files.", attempts);
  const until = input.budgetMs ? Date.now() + input.budgetMs : undefined;
  for (const p of COMPAT_PROVIDERS) {
    if (!key(p)) continue;
    let keyRejected = false;
    for (const model of await modelsFor(p)) {
      if (keyRejected) break;
      if (input.signal?.aborted) throw new DOMException("Cancelled", "AbortError");
      const label = p.name + ":" + model;
      const left = until ? until - Date.now() : Infinity;
      if (left < 8000) {
        attempts.push({ model: label, error: "skipped: time budget used up" });
        continue;
      }
      const timeout = AbortSignal.timeout(Math.min(input.timeoutMs ?? 120_000, left));
      try {
        const res = await fetch(p.base + "/chat/completions", {
          method: "POST",
          headers: { Authorization: "Bearer " + key(p), "Content-Type": "application/json" },
          body: JSON.stringify({
            model,
            messages: plain(input.messages),
            temperature: input.temperature ?? 0.4,
            max_tokens: Math.min(input.maxTokens ?? 8000, 16_000),
          }),
          signal: input.signal ? AbortSignal.any([input.signal, timeout]) : timeout,
        });
        const body = await res.text();
        if (!res.ok) {
          if (res.status === 401 || res.status === 403) keyRejected = true;
          attempts.push({ model: label, error: "HTTP " + res.status + ": " + body.slice(0, 200) });
          continue;
        }
        const json: any = JSON.parse(body);
        const text = String(json.choices?.[0]?.message?.content ?? "");
        if (!text.trim()) {
          attempts.push({ model: label, error: "empty completion" });
          continue;
        }
        const problem = input.accept?.(text);
        if (problem) {
          attempts.push({ model: label, error: "rejected reply: " + problem });
          continue;
        }
        const usage = json.usage
          ? { prompt: Number(json.usage.prompt_tokens) || undefined, completion: Number(json.usage.completion_tokens) || undefined }
          : undefined;
        return { text, model: label, attempts, usage };
      } catch (e: any) {
        if (input.signal?.aborted) throw new DOMException("Cancelled", "AbortError");
        attempts.push({ model: label, error: e?.name === "TimeoutError" ? "timed out" : String(e?.message ?? e).slice(0, 200) });
      }
    }
  }
  throw new CompatError("Every extra provider failed: " + attempts.map((a) => a.model + " (" + a.error + ")").join("; "), attempts);
}

