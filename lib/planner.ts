/**
 * Brief -> storyboard, and re-drafting one scene. Used by the lesson pipeline
 * (lib/pipeline.ts).
 */
import { chat, extractJson, type Message, type Part } from "./openrouter";
import { planChain } from "./models";
import { anyPicturePrompt, exampleLabels, picturePrompt, planSystemPrompt, planUserPrompt } from "./prompts";
import { carries, dropRepeats, lacksPicture, missesPicture, offTopic, onlyPictures, plainlyAsksFor, strengthen, validatePicture, wantedKinds, withLead } from "./pictures";
import { presetFor } from "./presets";
import { coercePicture, PLAN_JSON_SCHEMA, parsePlan, titleFrom, UNTITLED, type Plan, type RenderOptions, type Scene } from "./schema";

export type Attachment = { name: string; mime: string; data: string };

export async function makePlan(args: {
  prompt: string;
  attachments: Attachment[];
  options: RenderOptions;
  /** Reference material (scraped definitions and formulas), when the prompt was not expanded into a brief first. */
  reference?: string;
  signal?: AbortSignal;
}): Promise<{ plan: Plan; model: string; attempts: { model: string; error: string }[] }> {
  const parts: Part[] = [];
  const names: string[] = [];
  let needsPdfParser = false;

  for (const a of args.attachments) {
    names.push(a.name);
    if (a.mime.startsWith("image/")) {
      parts.push({ type: "image_url", image_url: { url: a.data } });
    } else if (a.mime === "application/pdf") {
      // OpenRouter parses the PDF for us; the pdf-text engine is free.
      needsPdfParser = true;
      parts.push({ type: "file", file: { filename: a.name, file_data: a.data } });
    } else {
      // Text-ish file: inline it, capped so one big file cannot eat the context.
      parts.push({ type: "text", text: "--- file: " + a.name + " ---\n" + a.data.slice(0, 40_000) });
    }
  }

  const userText = planUserPrompt({
    prompt: args.prompt,
    options: args.options,
    attachmentNote: names.length ? names.join(", ") : undefined,
    reference: args.reference,
  });
  parts.push({ type: "text", text: userText });

  const messages: Message[] = [
    { role: "system", content: planSystemPrompt() },
    { role: "user", content: parts.length === 1 ? userText : parts },
  ];

  let drifted = 0;
  const result = await chat({
    purpose: "plan",
    messages,
    models: planChain(),
    temperature: 0.6,
    maxTokens: 10000,
    // A storyboard is structured writing, not a puzzle; skipping reasoning is ~5x faster.
    reasoning: false,
    timeoutMs: 75_000,
    budgetMs: 110_000,
    signal: args.signal,
    jsonSchema: { name: "manim_plan", schema: PLAN_JSON_SCHEMA },
    plugins: needsPdfParser ? [{ id: "file-parser", pdf: { engine: "pdf-text" } }] : undefined,
    accept: (text) => {
      try {
        const plan = parsePlan(extractJson(text));
        // With an attachment, the subject may be in the file rather than the request.
        if (!args.attachments.length && offTopic(args.prompt, plan)) {
          drifted++;
          return "the storyboard is about something else (" + plan.title.slice(0, 60) + ")";
        }
        return null;
      } catch (e: any) {
        return "not a usable storyboard: " + String(e?.message ?? e).slice(0, 120);
      }
    },
  }).catch((e) => {
    // Slate can draw some topics by itself, so an empty quota need not stop those lessons.
    const own = args.attachments.length || args.signal?.aborted ? null : planWithoutModel(args.prompt);
    if (own) return { text: JSON.stringify(own), model: "slate", attempts: [] };
    if (!drifted) throw e;
    throw new Error("The free models kept writing about something else, so no storyboard was made. Try saying in one sentence what the video should teach, for example \"How does the water cycle work?\".");
  });

  const request = args.attachments.length ? "" : args.prompt;
  let plan = strengthen(request, parsePlan(extractJson(result.text)));
  if (missesPicture(request, plan)) {
    const lead = await askForPicture(request, args.options, args.signal);
    if (lead) plan = withLead(request, plan, lead);
  }
  if (lacksPicture(request, plan)) {
    const drawn = await askForAnyPicture(request, args.options, args.signal);
    if (drawn) plan = onlyPictures(request, { ...plan, insight: drawn.insight || plan.insight }, drawn.scenes);
  }
  plan = dropRepeats(plan);
  if (plan.title === UNTITLED) plan.title = titleFrom(args.prompt) || plan.scenes[0].title;
  // The preset owns the colours; models drift toward low-contrast picks.
  const preset = presetFor(args.options.preset);
  plan.style = { ...plan.style, background: preset.background, palette: [...preset.palette] };
  return { plan, model: result.model, attempts: result.attempts };
}

/** A lesson on a topic Slate has its own picture for, with no model involved; null for any other request. */
export function planWithoutModel(request: string): Plan | null {
  const picture = plainlyAsksFor(request);
  if (!picture) return null;
  const title = titleFrom(request) || UNTITLED;
  return withLead(request, parsePlan({ title, story: title, scenes: [{ id: 1, title, goal: title }] }), { picture });
}

/** For a storyboard with nothing in it that can be drawn: which one or two pictures would show this best? Never fails the lesson. */
async function askForAnyPicture(request: string, options: RenderOptions, signal?: AbortSignal) {
  const ask = anyPicturePrompt(request, options);
  const read = (text: string) => {
    const reply = extractJson(text) as Record<string, any>;
    const scenes = (Array.isArray(reply.scenes) ? reply.scenes : [reply]).slice(0, 2).map((s: any) => ({
      title: String(s?.title ?? "").trim(), narration: String(s?.narration ?? "").trim(), picture: coercePicture(s?.picture),
    }));
    return { insight: String(reply.insight ?? "").trim(), scenes: scenes.flatMap((s) => (s.picture ? [{ ...s, picture: s.picture }] : [])) };
  };
  try {
    const res = await chat({
      purpose: "picture",
      messages: [{ role: "system", content: ask.system }, { role: "user", content: ask.user }],
      models: planChain(),
      temperature: 0.3,
      maxTokens: 3000,
      reasoning: false,
      timeoutMs: 40_000,
      budgetMs: 60_000,
      signal,
      accept: (text) => {
        try {
          const { scenes } = read(text);
          if (!scenes.length) return "no picture";
          const faults = scenes.map((s) => carries(request, s.picture));
          return faults.some((f) => !f) ? null : faults[0];
        } catch {
          return "reply is not JSON";
        }
      },
    });
    const { insight, scenes } = read(res.text);
    const good = scenes.filter((s) => !carries(request, s.picture));
    return good.length ? { insight, scenes: good } : null;
  } catch {
    return null;
  }
}

/**
 * The picture a request calls for, asked for on its own. A small model that
 * loses it among a whole storyboard's fields fills one picture in well. Never
 * fails the lesson: without an answer the storyboard stays as it was.
 */
async function askForPicture(request: string, options: RenderOptions, signal?: AbortSignal) {
  const kind = wantedKinds(request)[0];
  const ask = picturePrompt(kind, request, options);
  if (!ask) return null;
  const read = (text: string) => {
    const reply = extractJson(text) as Record<string, any>;
    const picture = coercePicture({ ...(reply.picture ?? reply), kind });
    return { title: String(reply.title ?? "").trim(), picture };
  };
  try {
    const res = await chat({
      purpose: "picture",
      messages: [{ role: "system", content: ask.system }, { role: "user", content: ask.user }],
      models: planChain(),
      temperature: 0.3,
      maxTokens: 2000,
      reasoning: false,
      timeoutMs: 40_000,
      budgetMs: 60_000,
      signal,
      accept: (text) => {
        try {
          const { picture } = read(text);
          if (!picture) return "not a picture";
          const copied = picture.items.filter((x) => exampleLabels(kind).includes(x.label)).length;
          if (copied > 1 && copied * 2 >= picture.items.length) return "copied the example";
          const v = validatePicture(picture);
          return v.ok ? null : v.reason;
        } catch {
          return "reply is not JSON";
        }
      },
    });
    const { title, picture } = read(res.text);
    return picture && { title, picture };
  } catch (e) {
    if (signal?.aborted) throw e;
    return null;
  }
}

/**
 * Re-draft one scene of a storyboard, keeping the rest of the video (and its
 * notation) intact. `note` is direction from the learner or, for a math
 * repair, the checker's diagnostics.
 */
export async function redraftScene(args: {
  plan: Plan;
  sceneIndex: number;
  note?: string;
  signal?: AbortSignal;
}): Promise<{ scene: Scene; model: string }> {
  const { plan, sceneIndex: idx } = args;
  const target = plan.scenes[idx];
  if (!target) throw new Error("Scene index not found.");

  const systemPrompt = [
    "You are the director of a school animation studio in the tradition of 3Blue1Brown.",
    "Re-draft ONE scene of an approved storyboard so it explains its idea better: one moving image that carries the idea, concrete before abstract, equations coloured by the video's notation.",
    "Keep the scene's place in the story (what comes before and after must still connect) and keep every formula mathematically correct: each derivation step is tested numerically.",
    "Output ONLY a single JSON object for the scene, with this shape:",
    JSON.stringify(
      {
        id: target.id,
        title: "string",
        goal: "what the viewer understands after this scene",
        visual: "the one moving image",
        narration: "one caption line under 14 words",
        equations: ["exact LaTeX, one derivation step per entry"],
        derivation: [
          { latex: "the first step (also in equations)", relation: "start", why: "" },
          { latex: "= the next step", relation: "equals | limit | approx | implies | define", why: "the move, in a few words" },
        ],
        threeD: false,
        objects: [{ id: "python_id", type: "Axes", content: "function and domain, LaTeX, or precise spec", color: "#hex", position: "LEFT" }],
        frames: [{ t: 0, action: "Trace", targets: ["python_id"], duration: 2, detail: "what moves, where to, and what it shows" }],
        look: { glow: false, emphasis: "" },
        picture: target.picture,
        interactive: "null, or {kind: 'function'|'riemann'|'matrix', expr: 'a*x^2', params: [{name, label, min, max, step, value}], x: [xmin, xmax], y: null, point: '', tangent: false, secant: '', bounds: null, n: '', matrix: null, prompt: 'what to try'}",
      },
      null,
      2,
    ),
    "picture: null, or keep the scene's picture and change its values to follow the direction. A picture replaces equations, objects, frames and derivation: leave those [].",
    "No markdown fences, no explanation. JSON only.",
  ].join("\n");

  const neighbours = [plan.scenes[idx - 1], plan.scenes[idx + 1]]
    .map((s, k) => (s ? (k === 0 ? "PREVIOUS SCENE: " : "NEXT SCENE: ") + s.title + " - " + s.goal : ""))
    .filter(Boolean);

  const userPrompt = [
    "VIDEO: " + plan.title + ". " + plan.story,
    ...(plan.insight ? ["INSIGHT: " + plan.insight] : []),
    ...(plan.notation.length
      ? ["NOTATION: " + plan.notation.map((n) => n.symbol + " = " + n.meaning + " (" + n.color + ")").join("; ")]
      : []),
    ...neighbours,
    "SCENE TO RE-DRAFT (Scene " + target.id + "):",
    JSON.stringify(target, null, 2),
    args.note?.trim() ? "DIRECTION: " + args.note.trim() : "TASK: make this scene clearer and more visual.",
  ].join("\n");

  const res = await chat({
    purpose: "redraft",
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    models: planChain(),
    temperature: 0.5,
    maxTokens: 5000,
    reasoning: false,
    timeoutMs: 45_000,
    budgetMs: 90_000,
    signal: args.signal,
    accept: (text) => {
      try {
        extractJson(text);
        return null;
      } catch {
        return "reply is not JSON";
      }
    },
  });

  const parsed = extractJson(res.text) as Record<string, any>;
  // Same clean-up as a full plan (colour names, bad ids, blank goals...).
  const scene = parsePlan({ ...plan, scenes: [{ ...target, ...parsed, id: target.id }] }).scenes[0];
  return { scene, model: res.model };
}
