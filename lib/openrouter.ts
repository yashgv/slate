import {
  activeProvider,
  geminiCodeChain,
  geminiPlanChain,
  hasGeminiKey,
  hasOpenRouterKey,
  openRouterCodeChain,
  openRouterPlanChain,
  type ModelSpec,
} from "./models";
import { chatGemini } from "./gemini";
import { chatCompat, hasCompatProviders } from "./openai-compat";
import { log } from "./log";
import { recordModelCall } from "./metrics";
import { chatOllama } from "./ollama";

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";

export type TextPart = { type: "text"; text: string };
export type ImagePart = { type: "image_url"; image_url: { url: string } };
export type FilePart = { type: "file"; file: { filename: string; file_data: string } };
export type Part = TextPart | ImagePart | FilePart;

export type Message =
  | { role: "system"; content: string }
  | { role: "user"; content: string | Part[] }
  | { role: "assistant"; content: string };

export type ChatArgs = {
  messages: Message[];
  models: ModelSpec[];
  temperature?: number;
  maxTokens?: number;
  /** Attach a strict JSON schema on models that advertise support for it. */
  jsonSchema?: { name: string; schema: unknown };
  /**
   * Let thinking models reason before answering (default true). Off is several
   * times faster and fine for tasks that are mostly formatting.
   */
  reasoning?: boolean;
  /** OpenRouter plugins, e.g. the free pdf-text file parser. */
  plugins?: unknown[];
  /**
   * Per-model time limit. Free endpoints sometimes accept a request and then
   * stall for hours; past this we abandon that model and try the next one.
   */
  timeoutMs?: number;
  /**
   * Time budget for the whole chain. Per-model timeouts alone let three
   * stalled models cost three full timeouts in a row; past this we give up
   * and let the caller fall back.
   */
  budgetMs?: number;
  /**
   * Check a reply before accepting it; return a reason to reject it. A
   * rejected reply counts as that model failing, and the next one is tried.
   */
  accept?: (text: string) => string | null;
  signal?: AbortSignal;
  /** Internal: absolute deadline derived from budgetMs. */
  until?: number;
  skipGemini?: boolean;
  skipOllama?: boolean;
  /** What the call is for ("plan", "code", "repair", ...): reported in run metrics and logs. */
  purpose?: string;
};

/** Per-call limit: the model's own timeout, capped by what is left of the budget. */
function callTimeout(args: ChatArgs) {
  const own = args.timeoutMs ?? 120_000;
  return args.until ? Math.max(1000, Math.min(own, args.until - Date.now())) : own;
}

export type ChatResult = {
  text: string;
  model: string;
  /** Models tried and why each earlier one was skipped. */
  attempts: { model: string; error: string }[];
  /** Token counts, when the provider reports them. */
  usage?: { prompt?: number; completion?: number };
};

export class OpenRouterError extends Error {
  constructor(message: string, readonly attempts: { model: string; error: string }[]) {
    super(message);
    this.name = "OpenRouterError";
  }
}

function headers() {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) {
    throw new Error(
      "Neither GEMINI_API_KEY nor OPENROUTER_API_KEY is set. Add GEMINI_API_KEY to .env.local (https://aistudio.google.com/apikey)",
    );
  }
  return {
    Authorization: "Bearer " + key,
    "Content-Type": "application/json",
    // OpenRouter uses these for attribution; they are optional but polite.
    "HTTP-Referer": process.env.OPENROUTER_SITE_URL || "http://localhost:3000",
    "X-Title": process.env.OPENROUTER_SITE_NAME || "Slate",
  };
}

/** Errors that mean "this model cannot do that" rather than "the service is down". */
function isCapabilityError(status: number, body: string) {
  if (status === 404) return true;
  if (status !== 400 && status !== 422) return false;
  return /response_format|json_schema|structured|image|modality|not support|plugin/i.test(body);
}

async function callOnce(
  model: ModelSpec,
  args: ChatArgs,
  useJsonSchema: boolean,
  useReasoning: boolean,
): Promise<{ text: string; usage?: ChatResult["usage"] }> {
  const body: Record<string, unknown> = {
    model: model.id,
    messages: args.messages,
    temperature: args.temperature ?? 0.4,
    max_tokens: args.maxTokens ?? 8000,
  };
  if (args.plugins?.length) body.plugins = args.plugins;
  if (!useReasoning) body.reasoning = { enabled: false };
  if (useJsonSchema && args.jsonSchema) {
    body.response_format = {
      type: "json_schema",
      json_schema: { name: args.jsonSchema.name, strict: true, schema: args.jsonSchema.schema },
    };
  }

  const timeout = AbortSignal.timeout(callTimeout(args));
  const res = await fetch(OPENROUTER_URL, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify(body),
    signal: args.signal ? AbortSignal.any([args.signal, timeout]) : timeout,
  });

  const text = await res.text();
  if (!res.ok) {
    const err = new Error("HTTP " + res.status + ": " + text.slice(0, 600));
    (err as any).status = res.status;
    (err as any).body = text;
    throw err;
  }

  let json: any;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error("Non-JSON response: " + text.slice(0, 300));
  }

  // OpenRouter can return a 200 with an error envelope (upstream rate limits).
  if (json.error) throw new Error(json.error.message || JSON.stringify(json.error).slice(0, 400));

  const choice = json.choices?.[0];
  const content = choice?.message?.content;
  const out =
    typeof content === "string"
      ? content
      : Array.isArray(content)
        ? content.map((c: any) => c?.text ?? "").join("")
        : "";

  if (!out.trim()) {
    throw new Error("Empty completion (finish_reason=" + (choice?.finish_reason ?? "?") + ")");
  }
  const usage = json.usage ? { prompt: Number(json.usage.prompt_tokens) || undefined, completion: Number(json.usage.completion_tokens) || undefined } : undefined;
  return { text: out, usage };
}

/** The prompt carries images or files, so only vision models can answer it. */
function needsVisionFor(messages: Message[]) {
  return messages.some(
    (m) => Array.isArray(m.content) && m.content.some((p) => p.type === "image_url" || p.type === "file"),
  );
}

/** What is left of the caller's time budget, measured from `started`. */
function remainingBudget(input: ChatArgs, started: number) {
  return input.budgetMs ? input.budgetMs - (Date.now() - started) : undefined;
}

/**
 * Answer with the active provider, falling back to the other cloud provider
 * when it has a key. The fallback only gets what is left of the time budget,
 * so a route never runs past its own deadline.
 *
 *   openrouter (default) -> Gemini fallback
 *   gemini               -> OpenRouter fallback
 *   ollama               -> OpenRouter -> Gemini
 *
 * Every call is measured (lib/metrics.ts) and logged by purpose.
 */
export async function chat(input: ChatArgs): Promise<ChatResult> {
  const started = Date.now();
  const promptChars = input.messages.reduce(
    (n, m) => n + (typeof m.content === "string" ? m.content.length : m.content.reduce((k, p) => k + (p.type === "text" ? p.text.length : 0), 0)),
    0,
  );
  const report = (ok: boolean, r: Partial<ChatResult>) => {
    const call = {
      purpose: input.purpose ?? "other",
      model: r.model ?? null,
      ms: Date.now() - started,
      ok,
      attempts: (r.attempts?.length ?? 0) + (ok ? 1 : 0),
      promptChars,
      outputChars: r.text?.length ?? 0,
      promptTokens: r.usage?.prompt,
      completionTokens: r.usage?.completion,
    };
    recordModelCall(call);
    log.info("model.call", call);
  };
  try {
    const result = await chatAny(input);
    report(true, result);
    return result;
  } catch (e: any) {
    report(false, { attempts: e?.attempts });
    throw e;
  }
}

async function chatAny(input: ChatArgs): Promise<ChatResult> {
  const started = Date.now();
  const provider = activeProvider();

  if (provider === "ollama" && !input.skipOllama) {
    try {
      return await chatOllama(input);
    } catch (ollamaError: any) {
      console.warn("Ollama failed, falling back to cloud providers:", ollamaError.message);
    }
  }

  if (provider === "gemini" && !input.skipGemini) {
    try {
      return await chatGemini(input);
    } catch (geminiError: any) {
      const left = remainingBudget(input, started);
      if (!hasOpenRouterKey() || (left !== undefined && left < 15_000)) throw geminiError;
      console.warn("All Gemini models failed, falling back to OpenRouter:", geminiError.message);
      const models = input.jsonSchema || needsVisionFor(input.messages) ? openRouterPlanChain() : openRouterCodeChain();
      return await chatOpenRouter({ ...input, models, budgetMs: left });
    }
  }

  // Hold back part of the budget for the fallbacks (Gemini, then the extra
  // free providers). Without this, a few slow free models timing out one after
  // another use the whole budget, and the fallback that would have answered
  // never gets called.
  const geminiNext = !input.skipGemini && provider !== "gemini" && hasGeminiKey();
  const compatNext = hasCompatProviders() && !needsVisionFor(input.messages);
  const reserve = (geminiNext || compatNext) && input.budgetMs ? Math.min(75_000, Math.round(input.budgetMs * 0.35)) : 0;

  try {
    return await chatOpenRouter({ ...input, budgetMs: input.budgetMs ? input.budgetMs - reserve : undefined });
  } catch (openRouterError: any) {
    const enough = () => {
      const left = remainingBudget(input, started);
      return !input.signal?.aborted && (left === undefined || left >= 15_000);
    };
    if (geminiNext && enough()) {
      console.warn("All OpenRouter models failed, falling back to Gemini:", openRouterError.message);
      const models = input.jsonSchema || needsVisionFor(input.messages) ? geminiPlanChain() : geminiCodeChain();
      try {
        return await chatGemini({ ...input, models, budgetMs: remainingBudget(input, started) });
      } catch {
        /* next fallback */
      }
    }
    if (compatNext && enough()) {
      console.warn("Falling back to the extra free providers:", openRouterError.message);
      try {
        return await chatCompat({ ...input, budgetMs: remainingBudget(input, started) });
      } catch (e: any) {
        if (input.signal?.aborted) throw e;
      }
    }
    // The OpenRouter error is the one worth showing (it names the daily cap etc.).
    throw openRouterError;
  }
}

/** Walk an OpenRouter model chain until one succeeds. */
async function chatOpenRouter(input: ChatArgs): Promise<ChatResult> {
  // Check once up front: without a key every model in the chain fails the same
  // way, and repeating that N times buries the one thing the user must fix.
  headers();
  const args: ChatArgs = { ...input, until: input.budgetMs ? Date.now() + input.budgetMs : undefined };

  const attempts: { model: string; error: string }[] = [];
  // Skip vision-blind models when the prompt carries images or files.
  const needsVision = needsVisionFor(args.messages);

  const result = await walk(args.models, args, needsVision, attempts);
  if (result) return result;

  // Every model rate-limited at once is usually a burst, not an outage: the
  // upstream message literally says "retry shortly". One pass after a pause.
  const timeLeft = () => (args.until ? args.until - Date.now() : Infinity);
  if (attempts.length && attempts.every((a) => /HTTP 429|skipped/.test(a.error)) && timeLeft() > 20_000) {
    await new Promise((r) => setTimeout(r, 6000));
    const retried = await walk(args.models, args, needsVision, attempts);
    if (retried) return retried;
  }

  // The free tier churns and saturates: when the configured models are
  // retired (404), all busy (429), overloaded (503) or timing out, try
  // whatever OpenRouter currently lists as free before giving up.
  if (attempts.some((a) => /HTTP (404|429|500|502|503)|timed out|overloaded/i.test(a.error)) && timeLeft() > 20_000) {
    const tried = new Set(attempts.map((a) => a.model));
    const live = (await liveFreeModels()).filter(
      (m) => !tried.has(m.id) && (!needsVision || m.vision) && !isUnavailable(m.id),
    );
    const rescued = await walk(live.slice(0, 3), args, needsVision, attempts);
    if (rescued) return rescued;
  }

  throw new OpenRouterError(
    "All free models failed. Tried: " +
      attempts.map((a) => a.model + " (" + a.error + ")").join("; "),
    attempts,
  );
}

let liveCache: { at: number; models: ModelSpec[] } | null = null;

/** Currently-listed `:free` models, largest context first. Cached for an hour. */
async function liveFreeModels(): Promise<ModelSpec[]> {
  if (liveCache && Date.now() - liveCache.at < 3_600_000) return liveCache.models;
  try {
    const res = await fetch("https://openrouter.ai/api/v1/models");
    if (!res.ok) return [];
    const json: any = await res.json();
    const models: ModelSpec[] = (json.data ?? [])
      .filter((m: any) => typeof m.id === "string" && m.id.endsWith(":free"))
      .filter((m: any) => (m.architecture?.output_modalities ?? ["text"]).includes("text"))
      // Moderation classifiers are free too, but they cannot write a plan.
      .filter((m: any) => !/safety|guard/i.test(m.id))
      // Listed as free but only callable from OpenRouter's partner agent apps (403).
      .filter((m: any) => !/^thinkingmachines\/inkling/i.test(m.id))
      // Tiny models cannot write a Manim file or a storyboard.
      .filter((m: any) => !/\b(nano|2\.6b|[1-4]b)\b/i.test(m.id))
      .sort((a: any, b: any) => (b.context_length ?? 0) - (a.context_length ?? 0))
      .map((m: any) => ({
        id: m.id,
        label: m.name ?? m.id,
        vision: (m.architecture?.input_modalities ?? []).includes("image"),
        jsonSchema: (m.supported_parameters ?? []).includes("structured_outputs"),
        note: "discovered at runtime",
      }));
    liveCache = { at: Date.now(), models };
    return models;
  } catch {
    return [];
  }
}

/**
 * Models that answered 404 (endpoint retired, e.g. "Function not found for
 * account") or 403 (e.g. "only available on agentic harnesses") fail the same
 * way on every call, so each one costs a round trip per video for nothing.
 * Remember them for an hour.
 */
const unavailable = new Map<string, { until: number; why: string }>();
const UNAVAILABLE_MS = 3_600_000;

function isUnavailable(id: string) {
  const hit = unavailable.get(id);
  if (hit && hit.until > Date.now()) return hit.why;
  if (hit) unavailable.delete(id);
  return null;
}

async function walk(
  models: ModelSpec[],
  args: ChatArgs,
  needsVision: boolean,
  attempts: { model: string; error: string }[],
): Promise<ChatResult | null> {
  for (const model of models) {
    if (args.signal?.aborted) throw new DOMException("Cancelled", "AbortError");
    if (needsVision && !model.vision) {
      attempts.push({ model: model.id, error: "skipped: no vision support" });
      continue;
    }
    const down = isUnavailable(model.id);
    if (down) {
      attempts.push({ model: model.id, error: "skipped: " + down + " in the last hour" });
      continue;
    }
    if (args.until && args.until - Date.now() < 8000) {
      attempts.push({ model: model.id, error: "skipped: time budget used up" });
      continue;
    }

    let useJsonSchema = Boolean(args.jsonSchema) && model.jsonSchema;
    let useReasoning = args.reasoning ?? true;
    for (let tries = 0; tries < 3; tries++) {
      const currentTimeoutMs = callTimeout(args);
      try {
        const { text, usage } = await callOnce(model, args, useJsonSchema, useReasoning);
        const problem = args.accept?.(text);
        if (problem) {
          attempts.push({ model: model.id, error: "rejected reply: " + problem });
          break;
        }
        return { text, model: model.id, attempts, usage };
      } catch (e: any) {
        if (args.signal?.aborted) throw new DOMException("Cancelled", "AbortError");
        const status = e?.status ?? 0;
        const body = String(e?.body ?? e?.message ?? e);
        // A rejected key fails the same way for every model: stop here and let
        // the caller fall back to the other provider.
        if (status === 401) {
          attempts.push({ model: model.id, error: "HTTP 401: API key rejected" });
          throw new OpenRouterError("OpenRouter rejected the API key (HTTP 401). Check OPENROUTER_API_KEY.", attempts);
        }
        // The account-wide daily cap applies to every free model alike, so
        // walking the rest of the chain only burns time. Say so plainly.
        if (/free-models-per-day/.test(body)) {
          const reset = Number(body.match(/"X-RateLimit-Reset":"(\d+)"/)?.[1]);
          attempts.push({ model: model.id, error: "daily free-model limit reached" });
          throw new OpenRouterError(
            "OpenRouter's daily free-model limit for this API key is used up (50 requests a day " +
              "without credits; adding $10 of credits raises it to 1,000)." +
              (reset ? " It resets at " + new Date(reset).toUTCString() + "." : ""),
            attempts,
          );
        }
        // One retry without the structured-output header if that was the problem.
        if (useJsonSchema && isCapabilityError(status, body)) {
          useJsonSchema = false;
          continue;
        }
        // Thinking models can spend the whole token budget reasoning and return
        // nothing; asking again without reasoning usually gets a real answer.
        if (useReasoning && /Empty completion (finish_reason=length)/.test(body)) {
          useReasoning = false;
          continue;
        }
        const error =
          e?.name === "TimeoutError"
            ? "timed out after " + Math.round(currentTimeoutMs / 1000) + "s"
            : String(e?.message ?? e).slice(0, 300);
        attempts.push({ model: model.id, error });
        if (status === 404 || status === 403) {
          unavailable.set(model.id, { until: Date.now() + UNAVAILABLE_MS, why: "HTTP " + status });
        }
        break;
      }
    }
  }
  return null;
}

/**
 * Pull a JSON object out of a free-model reply: strip <think> preambles from
 * R1-class models, drop markdown fences, then take the outermost balanced
 * brace span so trailing prose does not break the parse.
 */
export function extractJson(raw: string): unknown {
  let s = raw.trim();
  s = s.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  s = s.replace(/^[\s\S]*?<\/think>/i, "").trim();

  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) s = fence[1].trim();

  try {
    return JSON.parse(s);
  } catch {
    /* fall through to brace scanning */
  }

  const start = s.indexOf("{");
  if (start === -1) throw new Error("No JSON object found in model reply.");

  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < s.length; i++) {
    const ch = s[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) {
        const candidate = s.slice(start, i + 1);
        try {
          return JSON.parse(candidate);
        } catch {
          // Tolerate trailing commas, a common free-model slip.
          return JSON.parse(candidate.replace(/,\s*([}\]])/g, "$1"));
        }
      }
    }
  }
  throw new Error("Unbalanced JSON in model reply.");
}

/** Pull a python file out of a reply that may or may not be fenced. */
export function extractPython(raw: string): string {
  let s = raw.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  s = s.replace(/^[\s\S]*?<\/think>/i, "").trim();

  // Pair fences by walking lines. A regex that treats every ``` as a possible
  // opener will happily capture the prose *between* a closing fence and the
  // next opening one, e.g. after a leading ```bash install snippet.
  const lines = s.split(/\r?\n/);
  const blocks: { lang: string; body: string }[] = [];
  let open: { lang: string; start: number } | null = null;

  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^\s*```\s*([A-Za-z0-9_+-]*)\s*$/);
    if (!m) continue;
    if (open) {
      blocks.push({ lang: open.lang, body: lines.slice(open.start, i).join("\n") });
      open = null;
    } else {
      open = { lang: m[1].toLowerCase(), start: i + 1 };
    }
  }
  // An unterminated fence still holds the file when the model hit its token cap.
  if (open) blocks.push({ lang: open.lang, body: lines.slice(open.start).join("\n") });

  if (blocks.length) {
    const best =
      blocks.find((b) => /^\s*from\s+manim\s+import/m.test(b.body)) ??
      blocks.find((b) => b.lang === "python" || b.lang === "py") ??
      blocks[0];
    if (best.body.trim()) return best.body.trim() + "\n";
  }

  const idx = s.search(/^\s*(from\s+manim|import\s+)/m);
  return (idx >= 0 ? s.slice(idx) : s).trim() + "\n";
}
