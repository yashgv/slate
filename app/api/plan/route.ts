import { NextResponse } from "next/server";
import { z } from "zod";
import { chat, extractJson, OpenRouterError, type Message, type Part } from "@/lib/openrouter";
import { planChain } from "@/lib/models";
import { planSystemPrompt, planUserPrompt } from "@/lib/prompts";
import { presetFor } from "@/lib/presets";
import { PLAN_JSON_SCHEMA, RenderOptions, parsePlan } from "@/lib/schema";

export const runtime = "nodejs";
export const maxDuration = 120;

const Attachment = z.object({
  name: z.string(),
  /** image/png, application/pdf, text/plain, ... */
  mime: z.string(),
  /** data: URL for images and PDFs, raw text for text/*. */
  data: z.string(),
});

const Body = z.object({
  prompt: z.string().default(""),
  attachments: z.array(Attachment).max(8).default([]),
  options: RenderOptions,
});

export async function POST(req: Request) {
  let body: z.infer<typeof Body>;
  try {
    body = Body.parse(await req.json());
  } catch (e: any) {
    return NextResponse.json({ error: "Bad request: " + e.message }, { status: 400 });
  }

  if (!body.prompt.trim() && !body.attachments.length) {
    return NextResponse.json({ error: "Give a prompt or attach a file." }, { status: 400 });
  }

  const parts: Part[] = [];
  const names: string[] = [];
  let needsPdfParser = false;

  for (const a of body.attachments) {
    names.push(a.name);
    if (a.mime.startsWith("image/")) {
      parts.push({ type: "image_url", image_url: { url: a.data } });
    } else if (a.mime === "application/pdf") {
      // OpenRouter parses the PDF for us; the pdf-text engine is free.
      needsPdfParser = true;
      parts.push({ type: "file", file: { filename: a.name, file_data: a.data } });
    } else {
      // Text-ish file: inline it, capped so one big file cannot eat the context.
      parts.push({
        type: "text",
        text: "--- file: " + a.name + " ---\n" + a.data.slice(0, 40_000),
      });
    }
  }

  const userText = planUserPrompt({
    prompt: body.prompt,
    options: body.options,
    attachmentNote: names.length ? names.join(", ") : undefined,
  });
  parts.push({ type: "text", text: userText });

  const messages: Message[] = [
    { role: "system", content: planSystemPrompt() },
    { role: "user", content: parts.length === 1 ? userText : parts },
  ];

  try {
    const result = await chat({
      messages,
      models: planChain(),
      temperature: 0.6,
      maxTokens: 8000,
      // A storyboard is structured writing, not a puzzle; skipping reasoning is ~5x faster.
      reasoning: false,
      timeoutMs: 75_000,
      budgetMs: 110_000,
      jsonSchema: { name: "manim_plan", schema: PLAN_JSON_SCHEMA },
      plugins: needsPdfParser
        ? [{ id: "file-parser", pdf: { engine: "pdf-text" } }]
        : undefined,
    });

    const plan = parsePlan(extractJson(result.text));
    // The preset owns the colours; models drift toward low-contrast picks.
    const preset = presetFor(body.options.preset);
    plan.style = { ...plan.style, background: preset.background, palette: [...preset.palette] };
    return NextResponse.json({ plan, model: result.model, attempts: result.attempts });
  } catch (e: any) {
    const status = e instanceof OpenRouterError ? 502 : 500;
    return NextResponse.json(
      { error: e?.message ?? "Planning failed.", attempts: e?.attempts ?? [] },
      { status },
    );
  }
}
