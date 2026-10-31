/**
 * Storyboard -> Manim code, and the repairs around it. Called by the render
 * pipeline (lib/pipeline.ts).
 */
import { chat, extractPython, OpenRouterError, type Message } from "./openrouter";
import { codeChain, repairChain } from "./models";
import {
  codeSystemPrompt,
  codeUserPrompt,
  fixSceneSystemPrompt,
  fixSceneUserPrompt,
  fixSystemPrompt,
  fixUserPrompt,
  polishSceneSystemPrompt,
  polishSceneUserPrompt,
  rewriteSceneUserPrompt,
  writeSceneUserPrompt,
} from "./prompts";
import { SCENE_CLASS, splitScenes } from "./scenes";
import type { Plan, RenderOptions } from "./schema";

export type CodeRequest = {
  plan: Plan;
  options: RenderOptions;
  /** Present on a repair pass. */
  previousCode?: string;
  error?: string;
  /** Polish pass: scene class name -> visual defects to fix (the scenes already render). */
  feedback?: Record<string, string>;
  /**
   * Fresh rewrite: scene class name -> every error it has hit so far. For a
   * scene that survived targeted repairs: rebuilt from its storyboard, simpler.
   */
  rewrite?: Record<string, string>;
  /**
   * Write these scene classes fresh against an existing header (passed as
   * previousCode): the other scenes of the file are unchanged and kept.
   */
  write?: string[];
  signal?: AbortSignal;
};

export type CodeResult = {
  code: string;
  model: string;
  attempts: { model: string; error: string }[];
  warnings: string[];
  repaired?: boolean;
  rewritten?: boolean;
  polished?: boolean;
};

class CodeRequestError extends Error {}

const ALLOWED_IMPORTS = new Set(["manim", "numpy", "math", "motionkit"]);
const BANNED = /\b(?:os|sys|subprocess|socket|shutil|requests|urllib|pathlib|importlib|pickle|ctypes)\b\s*(?:\.|$)/m;

const PY_KEYWORDS = /^(from|import|class|def|if|for|while|with|try|except|else|elif|finally|return|async|await|del|global|assert|raise|pass|print|lambda|not)\b/;

/** Every scene gets the toolkit's base class (backdrop, camera frame, auto-outro). */
function normalizeBases(code: string): string {
  return code
    .replace(/^(class\s+\w+\s*\(\s*)ThreeDScene(\s*\))/gm, "$1Studio3DScene$2")
    .replace(/^(class\s+\w+\s*\(\s*)(?:MovingCameraScene|Scene)(\s*\))/gm, "$1StudioScene$2");
}

/**
 * Deterministic clean-up of the model's file: toolkit base classes and the
 * import they need. Cheaper and surer than hoping a free model followed the
 * instruction.
 */
function normalize(code: string): string {
  let out = normalizeBases(code);
  if (!/^\s*from\s+motionkit\s+import\s+\*/m.test(out)) {
    out = /^\s*from\s+manim\s+import\s+\*.*$/m.test(out)
      ? out.replace(/^(\s*from\s+manim\s+import\s+\*.*)$/m, "$1\nfrom motionkit import *")
      : "from manim import *\nfrom motionkit import *\n" + out;
  }
  // Sanitize deprecated or hallucinated calls
  out = out.replace(/\bShowCreation\b/g, "Create");
  out = out.replace(/\bTextMobject\b/g, "Tex");
  out = out.replace(/\bTexMobject\b/g, "MathTex");
  out = out.replace(/\bLine\(([^)]*dash_length[^)]*)\)/g, "DashedLine($1)");
  // Replace unsafe .get_start() / .get_end() on indexed groups with .get_center()
  out = out.replace(/(\[\d+\])\.get_start\(\)/g, "$1.get_center()");
  out = out.replace(/(\[\d+\])\.get_end\(\)/g, "$1.get_center()");
  // Clamp excessive wait times (>2.5s) to 1.5s to prevent massive frame rendering delays
  out = out.replace(/\bself\.wait\(\s*([3-9]|\d{2,})\s*(?:\.\d+)?\s*\)/g, "self.wait(1.5)");
  // Clamp excessive animation run_times (>4s) to 2.0s
  out = out.replace(/\brun_time\s*=\s*([5-9]|\d{2,})(?:\.\d+)?\b/g, "run_time=2.0");
  return out;
}

/** Unindented lines that read as English rather than Python. */
function proseLines(code: string) {
  return code.split(/\r?\n/).filter((l) => /^[A-Za-z][A-Za-z']*\s+[A-Za-z]/.test(l) && !PY_KEYWORDS.test(l));
}

/**
 * Is this reply a usable scene file? Free reasoning models sometimes spill
 * their chain of thought into the answer ("We need to fix the error: ...") or
 * stop mid-file; rendering that wastes a whole attempt, so reject it here and
 * let the next model answer instead.
 */
function codeProblem(code: string, expectScenes: string[]): string | null {
  const scenes = [...code.matchAll(SCENE_CLASS)].map((m) => m[1]);
  if (!scenes.length || !/def\s+construct\s*\(/.test(code)) return "no Scene class with construct()";
  const prose = proseLines(code);
  if (prose.length >= 2) return "reply contains prose, not just code: " + prose[0].slice(0, 80);
  const missing = expectScenes.filter((s) => !scenes.includes(s));
  if (missing.length) return "missing scene classes: " + missing.join(", ");
  return null;
}

/**
 * The renderer reports each broken scene as "SceneN failed: ..." or "SceneN
 * took longer than ...". Map scene name -> its own error text.
 */
function sceneErrors(error: string, names: string[]): Record<string, string> {
  const marks = names
    .map((n) => ({ n, i: error.search(new RegExp("^" + n + " (?:failed:|took longer)", "m")) }))
    .filter((m) => m.i >= 0)
    .sort((a, b) => a.i - b.i);
  return Object.fromEntries(
    marks.map((m, k) => [m.n, error.slice(m.i, k + 1 < marks.length ? marks[k + 1].i : undefined)]),
  );
}

/** Pull the one class out of a per-scene reply, dropping any header or extra classes. */
function extractClass(text: string, name: string): string | null {
  const code = normalizeBases(extractPython(text));
  const start = code.search(new RegExp("^class\\s+" + name + "\\s*\\(", "m"));
  if (start === -1) return null;
  const rest = code.slice(start);
  const next = [...rest.matchAll(SCENE_CLASS)].find((m) => m.index! > 0);
  return (next ? rest.slice(0, next.index) : rest).trimEnd() + "\n\n\n";
}

/**
 * Cheap pre-flight mirror of the renderer's AST guard, so an obviously
 * unrunnable file never costs a round trip to the render service.
 */
function lint(code: string): string[] {
  const problems: string[] = [];
  const importRe = /^\s*(?:from\s+([A-Za-z_][\w.]*)\s+import|import\s+([A-Za-z_][\w.]*))/gm;
  for (const m of code.matchAll(importRe)) {
    const root = (m[1] ?? m[2] ?? "").split(".")[0];
    if (root && !ALLOWED_IMPORTS.has(root)) problems.push("disallowed import: " + root);
  }
  for (const bad of ["exec(", "eval(", "__import__", "open(", "compile("]) {
    if (code.includes(bad)) problems.push("disallowed call: " + bad);
  }
  if (BANNED.test(code)) problems.push("reference to a blocked module");
  if (!/class\s+\w+\s*\(\s*(?:StudioScene|Studio3DScene|Scene|MovingCameraScene|ThreeDScene)\b/.test(code)) {
    problems.push("no Scene subclass found");
  }
  return problems;
}

const COMMON = { temperature: 0.35, maxTokens: 16000 };
const REPAIR = {
  temperature: 0.15,
  // Repairs arrive pre-diagnosed (REPAIR_HINTS), and with thinking on the
  // repair models tend to narrate their reasoning instead of returning code.
  reasoning: false,
  timeoutMs: 90_000,
};

type ScenePrompt = (header: string, sceneCode: string, name: string) => Message[];

/**
 * OpenRouter's free tier allows ~20 requests a minute, so firing one call per
 * scene at once mostly buys 429s. Three in flight keeps a 6-scene rewrite fast
 * without tripping the limit.
 */
const SCENE_CONCURRENCY = 3;
/** Every per-scene rewrite must finish inside this budget. */
const REWRITE_DEADLINE_MS = 260_000;

/** Run `fn` over `items` with at most `limit` in flight; results keep input order. */
async function settleLimited<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>) {
  const results: PromiseSettledResult<R>[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      try {
        results[i] = { status: "fulfilled", value: await fn(items[i]) };
      } catch (reason) {
        results[i] = { status: "rejected", reason };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/**
 * Rewrite only the scenes named in `notes` (crash errors or polish feedback),
 * a few at a time, then splice them back. Returns null when no named scene is
 * in the file, so the caller can fall back to a whole-file repair.
 */
async function rewriteScenes(
  previousCode: string,
  notes: Record<string, string>,
  prompt: ScenePrompt,
  signal?: AbortSignal,
  purpose = "repair",
) {
  const parts = splitScenes(previousCode);
  if (!parts) return null;
  const failing = parts.blocks.filter((b) => notes[b.name]);
  if (!failing.length) return null;

  const deadline = Date.now() + REWRITE_DEADLINE_MS;
  const results = await settleLimited(failing, SCENE_CONCURRENCY, async (block) => {
    const left = deadline - Date.now();
    if (left < 20_000) {
      throw new OpenRouterError("Out of time before " + block.name + " could be rewritten.", []);
    }
    const r = await chat({
      ...REPAIR,
      purpose,
      models: repairChain(),
      maxTokens: 8000,
      budgetMs: Math.min(150_000, left),
      skipOllama: true,
      signal,
      messages: prompt(parts.header, block.code, block.name),
      accept: (text) => {
        const cls = extractClass(text, block.name);
        if (!cls) return "reply has no class " + block.name;
        if (!/def\s+construct\s*\(/.test(cls)) return "class has no construct()";
        if (proseLines(cls).length >= 2) return "reply contains prose, not just code";
        if (cls.trim() === normalizeBases(block.code).trim()) return "returned the class unchanged";
        return null;
      },
    });
    return { name: block.name, cls: extractClass(r.text, block.name)!, model: r.model, attempts: r.attempts };
  });
  return spliceResults(parts, results);
}

/** Splice the classes that came back into the file; fail only if none did. */
function spliceResults(
  parts: NonNullable<ReturnType<typeof splitScenes>>,
  results: PromiseSettledResult<{ name: string; cls: string; model: string; attempts: { model: string; error: string }[] }>[],
) {
  const fixed = new Map<string, string>();
  const models = new Set<string>();
  const attempts: { model: string; error: string }[] = [];
  for (const r of results) {
    if (r.status === "fulfilled") {
      fixed.set(r.value.name, r.value.cls);
      models.add(r.value.model);
      attempts.push(...r.value.attempts);
    } else {
      attempts.push(...((r.reason as any)?.attempts ?? []));
    }
  }
  if (!fixed.size) {
    throw new OpenRouterError("No model could rewrite the requested scenes.", attempts);
  }

  const code = parts.header + parts.blocks.map((b) => fixed.get(b.name) ?? b.code).join("");
  return {
    code: normalize(code),
    model: [...models].join(" + ") + " · fixed " + [...fixed.keys()].join(", "),
    attempts,
  };
}

/**
 * New scene classes against an existing header, a few at a time. Every class
 * must come back: a file with a scene missing is no use to the caller.
 */
async function writeScenes(header: string, names: string[], plan: Plan, options: RenderOptions, signal?: AbortSignal) {
  const stub = (n: string) => "class " + n + "(StudioScene):\n    def construct(self):\n        pass\n\n\n";
  const parts = splitScenes(header.replace(/\s*$/, "\n\n\n") + names.map(stub).join(""))!;
  const deadline = Date.now() + REWRITE_DEADLINE_MS;
  const results = await settleLimited(parts.blocks, SCENE_CONCURRENCY, async (block) => {
    const scene = plan.scenes.find((s) => "Scene" + s.id === block.name);
    const left = deadline - Date.now();
    if (!scene || left < 20_000) throw new OpenRouterError("Out of time before " + block.name + " could be written.", []);
    const r = await chat({
      ...COMMON,
      purpose: "write-scene",
      models: codeChain(),
      maxTokens: 8000,
      timeoutMs: 110_000,
      budgetMs: Math.min(180_000, left),
      skipOllama: true,
      signal,
      messages: [
        { role: "system", content: codeSystemPrompt(plan) },
        { role: "user", content: writeSceneUserPrompt(parts.header, block.name, scene, plan, options) },
      ],
      accept: (text) => {
        const cls = extractClass(text, block.name);
        if (!cls) return "reply has no class " + block.name;
        if (!/def\s+construct\s*\(/.test(cls)) return "class has no construct()";
        if (proseLines(cls).length >= 2) return "reply contains prose, not just code";
        return null;
      },
    });
    return { name: block.name, cls: extractClass(r.text, block.name)!, model: r.model, attempts: r.attempts };
  });
  const failed = results.filter((r) => r.status === "rejected");
  if (failed.length) {
    throw new OpenRouterError("No model could write " + failed.length + " of the new scenes.", failed.flatMap((r) => (r as any).reason?.attempts ?? []));
  }
  return spliceResults(parts, results);
}

/** Write, repair, rewrite or polish the scene file, depending on what the request carries. */
export async function generateCode(body: CodeRequest): Promise<CodeResult> {
  const { plan, options, signal } = body;
  const repairing = Boolean(body.previousCode && body.error);

  if (body.previousCode != null && body.write?.length) {
    const written = await writeScenes(body.previousCode, body.write, plan, options, signal);
    return { ...written, warnings: lint(written.code) };
  }

  if (body.previousCode && body.rewrite) {
    const rebuilt = await rewriteScenes(
      body.previousCode,
      body.rewrite,
      (header, code, name) => [
        { role: "system", content: codeSystemPrompt(plan) },
        {
          role: "user",
          content: rewriteSceneUserPrompt(
            header, code, name, body.rewrite![name], plan.scenes.find((s) => "Scene" + s.id === name), options,
          ),
        },
      ],
      signal,
      "rewrite",
    );
    if (!rebuilt) throw new CodeRequestError("None of those scenes are in the file.");
    return { ...rebuilt, warnings: lint(rebuilt.code), rewritten: true };
  }

  if (body.previousCode && body.feedback) {
    const polished = await rewriteScenes(
      body.previousCode,
      body.feedback,
      (header, code, name) => [
        { role: "system", content: polishSceneSystemPrompt() },
        {
          role: "user",
          content: polishSceneUserPrompt(
            header, code, body.feedback![name], plan.scenes.find((s) => "Scene" + s.id === name), options,
          ),
        },
      ],
      signal,
      "polish",
    );
    if (!polished) throw new CodeRequestError("None of those scenes are in the file.");
    return { ...polished, warnings: lint(polished.code), polished: true };
  }

  if (repairing) {
    const parts = splitScenes(body.previousCode!);
    const errors = parts ? sceneErrors(body.error!, parts.blocks.map((b) => b.name)) : {};
    const perScene = await rewriteScenes(
      body.previousCode!,
      errors,
      (header, code, name) => [
        { role: "system", content: fixSceneSystemPrompt() },
        { role: "user", content: fixSceneUserPrompt(header, code, errors[name]) },
      ],
      signal,
    );
    if (perScene) return { ...perScene, warnings: lint(perScene.code), repaired: true };
  }

  const messages: Message[] = repairing
    ? [
        { role: "system", content: fixSystemPrompt() },
        { role: "user", content: fixUserPrompt(body.previousCode!, body.error!) },
      ]
    : [
        { role: "system", content: codeSystemPrompt(plan) },
        { role: "user", content: codeUserPrompt(plan, options) },
      ];

  // A repair must keep every scene of the file it fixes; a fresh file must
  // have one class per storyboard scene.
  const expectScenes = repairing
    ? [...body.previousCode!.matchAll(SCENE_CLASS)].map((m) => m[1])
    : plan.scenes.map((s) => "Scene" + s.id);

  const result = await chat({
    ...(repairing ? { ...REPAIR, maxTokens: 16000, budgetMs: 180_000 } : COMMON),
    purpose: repairing ? "repair-file" : "code",
    messages,
    models: repairing ? repairChain() : codeChain(),
    skipOllama: true,
    signal,
    // If a model hangs or queues, abandon it after 110s so fallbacks get time to run.
    // A whole multi-scene file takes free models 60-100 s; 75 s cut good answers off.
    // chat() holds part of the budget back for the Gemini fallback.
    ...(repairing ? {} : { timeoutMs: 110_000, budgetMs: 270_000 }),
    accept: (text) => {
      const code = normalize(extractPython(text));
      // A "repair" identical to the broken file just burns another render.
      if (repairing && code.trim() === normalize(body.previousCode!).trim()) return "returned the file unchanged";
      return codeProblem(code, expectScenes);
    },
  });

  const code = normalize(extractPython(result.text));
  return { code, model: result.model, attempts: result.attempts, warnings: lint(code), repaired: repairing };
}
