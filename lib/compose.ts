/**
 * Storyboard -> scene file, doing only the work that changed.
 *
 * Each scene's class comes from the cheapest valid source:
 *   1. a trusted template (lib/templates.ts): no model call;
 *   2. the lesson's previous code, when that scene's spec and the shared
 *      context (title, notation, style, options) are unchanged;
 *   3. the model, for the scenes left: written against the previous file's
 *      header when it is still valid, otherwise a fresh file for just those
 *      scenes.
 * A whole file that already passed the check for exactly this storyboard is
 * reused from the code cache (lib/artifacts.ts) without any of the above.
 *
 * `CodeSpec` records, per scene, the spec hash its class was made from, so the
 * next render can tell a still-valid class from a stale one. Scene ids alone
 * are never enough: scene 2 after an edit is a different scene.
 */
import { hashOf, VERSIONS } from "./artifacts";
import { generateCode } from "./codegen";
import { splitScenes } from "./scenes";
import type { Plan, RenderOptions, Scene } from "./schema";
import { compileScene, templateHeader, templatesEnabled, type TemplateKind } from "./templates";

export type CodeSpec = {
  /** Hash of everything the scenes share (title, notation, style, options). */
  context: string;
  scenes: Record<string, { spec: string; source: "template" | "model"; kind?: TemplateKind }>;
};

/**
 * What every scene's code depends on besides its own spec. Quality and length
 * are left out on purpose: they only aim the coder's time budget, and the
 * renderer's check measures the real cost of whatever code it gets.
 */
export function codeContext(plan: Plan, options: RenderOptions): string {
  return hashOf("code-context", VERSIONS.code, VERSIONS.template, {
    title: plan.title, story: plan.story, insight: plan.insight, notation: plan.notation, style: plan.style,
    aspect: options.aspect, preset: options.preset, level: options.level, space: options.space, approach: options.approach,
  });
}

export function sceneSpecHash(scene: Scene): string {
  // Scenes saved before pictures existed have no field; null must hash the same, or every old lesson looks edited.
  const { picture, ...rest } = scene;
  return hashOf("scene", picture ? scene : rest);
}

/** Identity of a whole verified file: the context plus every scene, in order. */
export function planCodeKey(plan: Plan, options: RenderOptions): string {
  return hashOf("code", codeContext(plan, options), plan.scenes.map(sceneSpecHash), templatesEnabled());
}

export type Composed = {
  code: string;
  spec: CodeSpec;
  model: string | null;
  templated: string[];
  reused: string[];
  written: string[];
};

export async function composeCode(args: {
  plan: Plan;
  options: RenderOptions;
  previous: { code: string | null; spec: CodeSpec | null | undefined } | null;
  signal?: AbortSignal;
  say?: (text: string) => Promise<void>;
}): Promise<Composed> {
  const { plan, options, signal } = args;
  const context = codeContext(plan, options);
  const prevSpec = args.previous?.spec?.context === context ? args.previous.spec : null;
  const prevParts = prevSpec && args.previous?.code ? splitScenes(args.previous.code) : null;
  const prevBlocks = new Map((prevParts?.blocks ?? []).map((b) => [b.name, b.code]));

  const blocks = new Map<string, string>();
  const spec: CodeSpec = { context, scenes: {} };
  const templated: string[] = [];
  const reused: string[] = [];
  const need: Scene[] = [];

  for (const scene of plan.scenes) {
    const name = "Scene" + scene.id;
    const hash = sceneSpecHash(scene);
    const compiled = templatesEnabled() ? compileScene(plan, scene, options) : null;
    if (compiled) {
      blocks.set(name, compiled.code);
      spec.scenes[name] = { spec: hash, source: "template", kind: compiled.kind };
      templated.push(name);
      continue;
    }
    const before = prevSpec?.scenes[name];
    if (before?.spec === hash && before.source === "model" && prevBlocks.has(name)) {
      blocks.set(name, prevBlocks.get(name)!);
      spec.scenes[name] = { spec: hash, source: "model" };
      reused.push(name);
      continue;
    }
    need.push(scene);
  }

  let header = reused.length && prevParts ? prevParts.header : templateHeader(plan);
  let model: string | null = null;
  const written = need.map((s) => "Scene" + s.id);

  if (need.length) {
    let done = false;
    if (prevParts) {
      // The old header (notation constants, shared functions) is still valid:
      // write only the new scenes against it.
      await args.say?.("Writing " + written.join(", ") + " (the other scenes are unchanged)…");
      try {
        const gen = await generateCode({ plan, options, previousCode: prevParts.header, write: written, signal });
        const parts = splitScenes(gen.code);
        for (const b of parts?.blocks ?? []) if (written.includes(b.name)) blocks.set(b.name, b.code);
        header = prevParts.header;
        model = gen.model;
        done = written.every((n) => blocks.has(n));
      } catch (e: any) {
        if (e?.name === "AbortError" || signal?.aborted) throw e;
      }
    }
    if (!done) {
      // A fresh file for every scene the model owns: the ones it must write and
      // the ones reused above, so they all share one header.
      const own = plan.scenes.filter((s) => written.includes("Scene" + s.id) || reused.includes("Scene" + s.id));
      await args.say?.(templated.length ? "Directing " + own.length + " of " + plan.scenes.length + " scenes (the rest come from templates)…" : "Directing the animation…");
      const gen = await generateCode({ plan: { ...plan, scenes: own }, options, signal });
      const parts = splitScenes(gen.code);
      if (!parts) throw new Error("The generated file has no scene classes.");
      header = parts.header;
      for (const b of parts.blocks) blocks.set(b.name, b.code);
      for (const n of reused.splice(0)) written.push(n);
      model = gen.model;
    }
    for (const s of plan.scenes) {
      const name = "Scene" + s.id;
      if (!spec.scenes[name] || written.includes(name)) spec.scenes[name] = { spec: sceneSpecHash(s), source: "model" };
    }
  }

  const missing = plan.scenes.map((s) => "Scene" + s.id).filter((n) => !blocks.has(n));
  if (missing.length) throw new Error("No code was produced for " + missing.join(", ") + ".");
  const code = header.replace(/\s*$/, "\n\n\n") + plan.scenes.map((s) => blocks.get("Scene" + s.id)!.replace(/\s*$/, "\n\n\n")).join("");
  return { code, spec, model, templated, reused, written };
}
