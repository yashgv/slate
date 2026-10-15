import { NextResponse } from "next/server";
import { z } from "zod";
import { chat, extractPython, OpenRouterError, type Message } from "@/lib/openrouter";
import { codeChain, repairChain } from "@/lib/models";
import {
  codeSystemPrompt,
  codeUserPrompt,
  fixSceneSystemPrompt,
  fixSceneUserPrompt,
  fixSystemPrompt,
  fixUserPrompt,
} from "@/lib/prompts";
import { Plan, RenderOptions } from "@/lib/schema";

export const runtime = "nodejs";
export const maxDuration = 300;

const Body = z.object({
  plan: Plan,
  options: RenderOptions,
  /** Present on a repair pass. */
  previousCode: z.string().optional(),
  error: z.string().optional(),
});

const ALLOWED_IMPORTS = new Set(["manim", "numpy", "math", "motionkit"]);
const BANNED = /\b(?:os|sys|subprocess|socket|shutil|requests|urllib|pathlib|importlib|pickle|ctypes)\b\s*(?:\.|$)/m;

const SCENE_CLASS = /^class\s+(\w+)\s*\(\s*(?:StudioScene|Studio3DScene|Scene|MovingCameraScene|ThreeDScene)\s*\)/gm;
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

/** Split a file into its shared header and one block per scene class, in order. */
function splitScenes(code: string) {
  const matches = [...code.matchAll(SCENE_CLASS)];
  if (!matches.length) return null;
  return {
    header: code.slice(0, matches[0].index),
    blocks: matches.map((m, i) => ({
      name: m[1],
      code: code.slice(m.index, i + 1 < matches.length ? matches[i + 1].index : code.length),
    })),
  };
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

/**
 * Repair only the scenes that crashed, all at once, then splice them back.
 * Returns null when the error is not scene-specific (syntax error, sandbox
 * rejection, a crash in the header), so the caller repairs the whole file.
 */
async function repairScenes(previousCode: string, error: string) {
  const parts = splitScenes(previousCode);
  if (!parts) return null;
  const errors = sceneErrors(error, parts.blocks.map((b) => b.name));
  const failing = parts.blocks.filter((b) => errors[b.name]);
  if (!failing.length) return null;

  const results = await Promise.allSettled(
    failing.map((block) =>
      chat({
        ...REPAIR,
        models: repairChain(),
        maxTokens: 8000,
        budgetMs: 150_000,
        messages: [
          { role: "system", content: fixSceneSystemPrompt() },
          { role: "user", content: fixSceneUserPrompt(parts.header, block.code, errors[block.name]) },
        ],
        accept: (text) => {
          const cls = extractClass(text, block.name);
          if (!cls) return "reply has no class " + block.name;
          if (!/def\s+construct\s*\(/.test(cls)) return "class has no construct()";
          if (proseLines(cls).length >= 2) return "reply contains prose, not just code";
          if (cls.trim() === normalizeBases(block.code).trim()) return "returned the class unchanged";
          return null;
        },
      }).then((r) => ({ name: block.name, cls: extractClass(r.text, block.name)!, model: r.model, attempts: r.attempts })),
    ),
  );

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
    throw new OpenRouterError("No repair model could fix the failing scenes.", attempts);
  }

  const code = parts.header + parts.blocks.map((b) => fixed.get(b.name) ?? b.code).join("");
  return {
    code: normalize(code),
    model: [...models].join(" + ") + " · fixed " + [...fixed.keys()].join(", "),
    attempts,
  };
}

export async function POST(req: Request) {
  let body: z.infer<typeof Body>;
  try {
    body = Body.parse(await req.json());
  } catch (e: any) {
    return NextResponse.json({ error: "Bad request: " + e.message }, { status: 400 });
  }

  const repairing = Boolean(body.previousCode && body.error);

  try {
    if (repairing) {
      const perScene = await repairScenes(body.previousCode!, body.error!);
      if (perScene) {
        return NextResponse.json({ ...perScene, warnings: lint(perScene.code), repaired: true });
      }
    }

    const messages: Message[] = repairing
      ? [
          { role: "system", content: fixSystemPrompt() },
          { role: "user", content: fixUserPrompt(body.previousCode!, body.error!) },
        ]
      : [
          { role: "system", content: codeSystemPrompt() },
          { role: "user", content: codeUserPrompt(body.plan, body.options) },
        ];

    // A repair must keep every scene of the file it fixes; a fresh file must
    // have one class per storyboard scene.
    const expectScenes = repairing
      ? [...body.previousCode!.matchAll(SCENE_CLASS)].map((m) => m[1])
      : body.plan.scenes.map((s) => "Scene" + s.id);

    const result = await chat({
      ...(repairing ? { ...REPAIR, maxTokens: 16000, budgetMs: 180_000 } : COMMON),
      messages,
      models: repairing ? repairChain() : codeChain(),
      // If a model hangs or queues, abandon it after 75s so fallbacks get time to run.
      ...(repairing ? {} : { timeoutMs: 75_000, budgetMs: 260_000 }),
      accept: (text) => {
        const code = normalize(extractPython(text));
        // A "repair" identical to the broken file just burns another render.
        if (repairing && code.trim() === normalize(body.previousCode!).trim()) return "returned the file unchanged";
        return codeProblem(code, expectScenes);
      },
    });

    const code = normalize(extractPython(result.text));
    return NextResponse.json({
      code,
      model: result.model,
      attempts: result.attempts,
      warnings: lint(code),
      repaired: repairing,
    });
  } catch (e: any) {
    const status = e instanceof OpenRouterError ? 502 : 500;
    return NextResponse.json(
      { error: e?.message ?? "Code generation failed.", attempts: e?.attempts ?? [] },
      { status },
    );
  }
}
