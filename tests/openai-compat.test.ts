/**
 * The extra free providers (Groq, Cerebras): only with a key, live model
 * discovery, walking past rate limits and rejected keys, text-only prompts.
 * fetch is stubbed: no request leaves the machine.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chatCompat, configuredCompatProviders, modelsFor, COMPAT_PROVIDERS } from "@/lib/openai-compat";

const groq = COMPAT_PROVIDERS.find((p) => p.name === "groq")!;
const calls: { url: string; model?: string }[] = [];

function stub(handler: (url: string, body: any) => { status: number; json: unknown }) {
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ url, model: body?.model });
    const r = handler(url, body);
    return new Response(JSON.stringify(r.json), { status: r.status });
  });
}

beforeEach(() => {
  calls.length = 0;
  delete process.env.GROQ_API_KEY;
  delete process.env.CEREBRAS_API_KEY;
  delete process.env.GROQ_MODELS;
});
afterEach(() => vi.unstubAllGlobals());

describe("extra free providers", () => {
  it("are off without keys", () => {
    expect(configuredCompatProviders()).toEqual([]);
  });

  it("GROQ_MODELS overrides the model list", async () => {
    process.env.GROQ_API_KEY = "k";
    process.env.GROQ_MODELS = "a, b";
    expect(await modelsFor(groq)).toEqual(["a", "b"]);
  });

  it("walks past a rate-limited model and answers with the next, then the next provider", async () => {
    process.env.GROQ_API_KEY = "gk";
    process.env.CEREBRAS_API_KEY = "ck";
    process.env.GROQ_MODELS = "busy-model";
    stub((url, body) => {
      if (url.endsWith("/models")) return { status: 200, json: { data: [{ id: "gpt-oss-120b" }] } };
      if (body.model === "busy-model") return { status: 429, json: { error: "rate limited" } };
      return { status: 200, json: { choices: [{ message: { content: "{\"ok\":true}" } }], usage: { prompt_tokens: 5, completion_tokens: 3 } } };
    });
    const r = await chatCompat({ messages: [{ role: "user", content: "hi" }], models: [] });
    expect(r.model).toBe("cerebras:gpt-oss-120b");
    expect(r.attempts[0]).toMatchObject({ model: "groq:busy-model" });
    expect(r.usage).toEqual({ prompt: 5, completion: 3 });
  });

  it("stops using a provider whose key is rejected", async () => {
    process.env.GROQ_API_KEY = "bad";
    process.env.GROQ_MODELS = "m1,m2";
    stub(() => ({ status: 401, json: { error: "invalid key" } }));
    await expect(chatCompat({ messages: [{ role: "user", content: "hi" }], models: [] })).rejects.toThrow(/groq:m1 \(HTTP 401/);
    expect(calls.filter((c) => c.model).map((c) => c.model)).toEqual(["m1"]);
  });

  it("refuses prompts with images (left to the vision chains)", async () => {
    process.env.GROQ_API_KEY = "k";
    stub(() => ({ status: 200, json: {} }));
    await expect(
      chatCompat({ messages: [{ role: "user", content: [{ type: "image_url", image_url: { url: "data:," } }] }], models: [] }),
    ).rejects.toThrow(/text-only/);
    expect(calls).toEqual([]);
  });

  it("rejects replies the caller's check refuses", async () => {
    process.env.GROQ_API_KEY = "k";
    process.env.GROQ_MODELS = "m1";
    stub(() => ({ status: 200, json: { choices: [{ message: { content: "not json" } }] } }));
    await expect(
      chatCompat({ messages: [{ role: "user", content: "hi" }], models: [], accept: (t) => (t.startsWith("{") ? null : "not JSON") }),
    ).rejects.toThrow(/rejected reply: not JSON/);
  });
});
