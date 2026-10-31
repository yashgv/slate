/**
 * Ollama client for local and cloud Ollama models.
 *
 * With LLM_PROVIDER=ollama it runs first, before the remote APIs.
 * - Code tasks use maternion/manim-coder:latest first, with gemma4:31b-cloud fallback.
 * - Simple tasks (plan / enhance) use gemma4:31b-cloud for sub-second responses.
 */

import type { ChatArgs, ChatResult } from "./openrouter";

const OLLAMA_DEFAULT_BASE_URL = "http://127.0.0.1:11434";
const OLLAMA_DEFAULT_MODEL = "gemma4:31b-cloud";
const OLLAMA_MANIM_CODER = "maternion/manim-coder:latest";

class OllamaError extends Error {
  constructor(message: string, readonly attempts: { model: string; error: string }[]) {
    super(message);
    this.name = "OllamaError";
  }
}

function ollamaBaseUrl(): string {
  return (process.env.OLLAMA_BASE_URL || process.env.OLLAMA_HOST || OLLAMA_DEFAULT_BASE_URL).replace(/\/+$/, "");
}

/** Ollama answers first only when chosen explicitly (LLM_PROVIDER=ollama). */
function extractBase64(urlOrData: string): string | null {
  const match = urlOrData.match(/^data:[^;]+;base64,(.+)$/);
  return match ? match[1] : null;
}

type OllamaChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
  images?: string[];
};

function formatOllamaMessages(messages: ChatArgs["messages"]): OllamaChatMessage[] {
  const out: OllamaChatMessage[] = [];

  for (const m of messages) {
    if (typeof m.content === "string") {
      out.push({ role: m.role, content: m.content });
      continue;
    }

    let combinedText = "";
    const images: string[] = [];

    for (const part of m.content) {
      if (part.type === "text") {
        combinedText += (combinedText ? "\n" : "") + part.text;
      } else if (part.type === "image_url") {
        const b64 = extractBase64(part.image_url.url);
        if (b64) images.push(b64);
      } else if (part.type === "file") {
        combinedText += `\n--- file: ${part.file.filename} ---\n${part.file.file_data}`;
      }
    }

    out.push({
      role: m.role,
      content: combinedText,
      ...(images.length > 0 ? { images } : {}),
    });
  }

  return out;
}

async function chatOllamaOnce(
  modelName: string,
  args: ChatArgs,
  timeoutMs: number,
): Promise<string> {
  const baseUrl = ollamaBaseUrl();
  const url = `${baseUrl}/api/chat`;

  const ollamaMessages = formatOllamaMessages(args.messages);

  if (args.jsonSchema && ollamaMessages.length > 0) {
    const last = ollamaMessages[ollamaMessages.length - 1];
    if (last.role === "user" && !last.content.includes('"scenes"')) {
      last.content += "\n\nImportant: Output ONLY a valid JSON object with a non-empty 'scenes' array.";
    }
  }

  const payload: Record<string, unknown> = {
    model: modelName,
    messages: ollamaMessages,
    stream: false,
    options: {
      temperature: args.temperature ?? 0.6,
      num_predict: args.maxTokens ?? 8000,
      num_ctx: 4096,
    },
  };

  if (args.jsonSchema) {
    payload.format = "json";
  }

  const signal = AbortSignal.timeout(timeoutMs);

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
    signal,
  });

  const data = (await res.json().catch(() => ({}))) as {
    message?: { content?: string };
    error?: string;
  };

  if (!res.ok || data.error) {
    throw new Error(data.error || `Ollama HTTP ${res.status}: ${res.statusText}`);
  }

  const text = data.message?.content?.trim();
  if (!text) {
    throw new Error("Ollama returned an empty response");
  }

  return text;
}

function getCandidateModels(input: ChatArgs): string[] {
  // Check if this is a coding or repair task
  const isCode =
    !input.jsonSchema &&
    input.messages.some(
      (m) =>
        typeof m.content === "string" &&
        (m.content.includes("class Scene") ||
          m.content.includes("from motionkit") ||
          m.content.includes("senior Manim") ||
          m.content.includes("APPROVED STORYBOARD") ||
          m.content.includes("failed to render") ||
          m.content.includes("FAILING CLASS") ||
          m.content.includes("FAILED SCRIPT")),
    );

  if (isCode) {
    const codeOverride = process.env.OLLAMA_CODE_MODEL;
    if (codeOverride) {
      return [...codeOverride.split(",").map((s) => s.trim()), OLLAMA_DEFAULT_MODEL];
    }
    // Try specialized maternion/manim-coder first, fallback to fast cloud gemma4
    return [OLLAMA_MANIM_CODER, OLLAMA_DEFAULT_MODEL];
  }

  // Simple task (Plan / Enhance)
  const planOverride = process.env.OLLAMA_PLAN_MODEL || process.env.OLLAMA_MODEL;
  if (planOverride) {
    return planOverride.split(",").map((s) => s.trim());
  }
  return [OLLAMA_DEFAULT_MODEL];
}

export async function chatOllama(input: ChatArgs): Promise<ChatResult> {
  const candidateModels = getCandidateModels(input).filter(
    (v, i, a) => a.indexOf(v) === i && Boolean(v),
  );

  const attempts: { model: string; error: string }[] = [];
  const timeoutMs = Math.min(input.timeoutMs ?? 75_000, 75_000);

  for (const model of candidateModels) {
    try {
      const text = await chatOllamaOnce(model, input, timeoutMs);
      if (input.accept) {
        const rejection = input.accept(text);
        if (rejection) {
          attempts.push({ model, error: `Rejected: ${rejection}` });
          continue;
        }
      }
      return { text, model: `ollama/${model}`, attempts };
    } catch (e: any) {
      attempts.push({ model, error: e?.message ?? String(e) });
    }
  }

  throw new OllamaError(
    `All Ollama models failed. Tried: ${attempts.map((a) => `${a.model} (${a.error})`).join("; ")}`,
    attempts,
  );
}
