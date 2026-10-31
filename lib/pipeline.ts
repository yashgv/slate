/**
 * The lesson pipeline, run on the server so a refresh, a closed tab or a
 * second device never interrupts it:
 *
 *   plan:   storyboard -> Math Checks -> bounded repair -> planned
 *   render: code (templates, reused scenes, model) -> check every scene ->
 *           deterministic fixes, then bounded model repairs -> render ->
 *           store the video -> review and polish (upgrades the video) -> ready
 *   clip:   one alternative scene ("show it visually") -> code -> render
 *
 * Incremental: every stage's output is keyed by a hash of its inputs, so work
 * is reused instead of repeated. An identical prompt reuses the storyboard
 * (lib/artifacts.ts); unchanged scenes keep their code (lib/compose.ts); the
 * renderer keeps check results and clips by code. A failed scene is repaired
 * on its own; an edited scene invalidates only itself.
 *
 * Every stage is written to the lesson as it happens, so the page shows real
 * progress, and timed (lib/metrics.ts). One operation per lesson at a time;
 * renders share a small number of slots (PIPELINE_CONCURRENCY, default 1)
 * behind a bounded queue, because a small instance can afford one Manim
 * render at a time. A server restart mid-operation resumes it once, from the
 * last saved stage, the next time the lesson is opened.
 *
 * State lives on globalThis: route handlers may load this module more than
 * once, but there is one pipeline per process.
 */
import { randomBytes } from "node:crypto";
import { cacheGet, cachePut, hashOf, once, VERSIONS } from "./artifacts";
import { generateCode, type CodeResult } from "./codegen";
import { composeCode, planCodeKey, type CodeSpec } from "./compose";
import { enhancePrompt, isAlreadyDetailed } from "./enhancer";
import { classifyFailure, scaleHeavyScene, TRANSIENT, type FailureKind } from "./failures";
import { BUSY, type Branch, type Lesson } from "./lesson";
import { log, publicError } from "./log";
import { checkCorrespondence, checkPlan, checkRender, type MathCheck } from "./math/checks";
import {
  finishRun, markStage, newRun, recordRender, recordRepair, summarizeRun, withRun, currentRun, type RunMetrics,
} from "./metrics";
import { planChain } from "./models";
import { makePlan, redraftScene, type Attachment } from "./planner";
import { planSystemPrompt } from "./prompts";
import {
  assertRendererCurrent,
  fetchJobFile,
  ScriptRejected,
  startRender as rendererStart,
  UnknownJob,
  waitForJob,
  type RendererJob,
} from "./renderer";
import { reviewJob } from "./review";
import { spliceScenes, splitScenes } from "./scenes";
import { extractSearchQuery, searchDomainKnowledge } from "./scraper";
import type { Plan, RenderOptions, ReviewResult, SceneReview } from "./schema";
import * as store from "./store";

const RENDER_SLOTS = Math.max(1, Number(process.env.PIPELINE_CONCURRENCY || 1));
const MAX_QUEUE = Math.max(1, Number(process.env.PIPELINE_QUEUE || 6));
/** Generous: on a small server a 3D-heavy video can take a while. */
const RENDER_TIMEOUT_MS = Number(process.env.PIPELINE_RENDER_TIMEOUT_MIN || 28) * 60_000;
/**
 * The repair ladder, per scene and per run: a deterministic fix where one
 * exists (a too-heavy scene is shortened), then at most REPAIR_ATTEMPTS
 * targeted model repairs and REWRITE_ATTEMPTS rewrites from the storyboard,
 * then give up on that scene (the rest still render). A repeated error skips
 * straight to the next rung: repeating a fix that did not work only burns
 * time and quota. Transient renderer failures are retried, never repaired.
 */
const REPAIR_ATTEMPTS = Math.max(0, Number(process.env.REPAIR_ATTEMPTS ?? 1));
const REWRITE_ATTEMPTS = Math.max(0, Number(process.env.REWRITE_ATTEMPTS ?? 1));
/** Check rounds: one per rung, plus the deterministic fix and the final re-check. */
const MAX_FIX_ROUNDS = REPAIR_ATTEMPTS + REWRITE_ATTEMPTS + 2;
/** Wall-clock budget for fixing before the real render; past it, render what runs. */
const FIX_BUDGET_MS = Number(process.env.PIPELINE_FIX_BUDGET_MIN || 8) * 60_000;
/** Review-and-polish rounds after a clean render (0 turns the review off). */
const MAX_POLISH = Math.max(0, Number(process.env.POLISH_ROUNDS ?? 2));
/** Scenes whose maths failed a check get one targeted re-draft each, at most this many. */
const MAX_MATH_REPAIRS = 2;
/**
 * How the prompt becomes a storyboard. "direct" (default): one model call,
 * with scraped reference material in the prompt and the brief-writing
 * guidance folded into the planner's instructions. "brief": the older two
 * calls, a written brief first, then the storyboard.
 */
const PLAN_MODE = (process.env.PLAN_MODE ?? "direct").toLowerCase() === "brief" ? "brief" : "direct";
/** HD lessons: render a quick preview first so a video is there minutes earlier (costs one extra preview render). */
const DRAFT_FIRST = process.env.DRAFT_FIRST === "1";

type Op = "plan" | "render" | "clip";

type State = {
  active: Map<string, { op: Op; controller: AbortController; startedAt: number }>;
  /** Lesson ids waiting for a render slot, in order. */
  queue: string[];
  running: number;
  waiters: (() => void)[];
};

const g = globalThis as unknown as { __slatePipeline?: State };
const state: State = (g.__slatePipeline ??= { active: new Map(), queue: [], running: 0, waiters: [] });

export class Busy extends Error {}

export function isActive(id: string) {
  return state.active.has(id);
}

/** 0 = rendering now; n = n lessons ahead; null = not waiting. */
export function queuePosition(id: string): number | null {
  const i = state.queue.indexOf(id);
  return i === -1 ? null : i;
}

export function cancel(id: string): boolean {
  const run = state.active.get(id);
  if (!run) return false;
  run.controller.abort();
  return true;
}

/**
 * After a restart nothing is running, but a lesson may still say "planning"
 * or "rendering". The first time, pick the operation up again: everything it
 * finished is saved (the storyboard, the code, the renderer's check results
 * and clips), so it resumes from the last valid stage. A second interruption
 * of the same operation is reported instead, so a crash it causes cannot loop.
 */
export async function reconcile(lesson: Lesson): Promise<Lesson> {
  const staleClip = lesson.branches.some((b) => b.clip && (b.clip.status === "queued" || b.clip.status === "rendering"));
  if ((!BUSY.includes(lesson.status) && !staleClip) || isActive(lesson.id)) return lesson;

  const run = lesson.run;
  if (BUSY.includes(lesson.status) && run && run.resumes < 1 && Date.now() - Date.parse(run.startedAt) < 6 * 3_600_000) {
    try {
      if (run.op === "plan") {
        startPlan(lesson.id, (await store.readJson<Attachment[]>(lesson.id, "attachments.json")) ?? [], { resume: true });
      } else if (lesson.plan) {
        startRender(lesson.id, { resume: true });
      }
      if (isActive(lesson.id)) return lesson;
    } catch (e) {
      if (e instanceof Busy) return lesson;
      log.warn("pipeline.resume_failed", { lesson: lesson.id, error: (e as any)?.message });
    }
  }

  return store.update(lesson.id, (l) => {
    if (BUSY.includes(l.status)) {
      l.status = l.video ? "ready" : l.plan ? "planned" : "failed";
      l.error = "This step was interrupted (the server restarted). Run it again: finished work is kept.";
      l.stage = "";
    }
    for (const b of l.branches) {
      if (b.clip && (b.clip.status === "queued" || b.clip.status === "rendering")) {
        b.clip = { status: "failed", error: "Interrupted by a server restart." };
      }
    }
    return l;
  });
}

function begin(id: string, op: Op) {
  if (state.active.has(id)) throw new Busy("This lesson is already busy: " + state.active.get(id)!.op + ".");
  const controller = new AbortController();
  state.active.set(id, { op, controller, startedAt: Date.now() });
  return controller.signal;
}

function end(id: string) {
  state.active.delete(id);
}

/**
 * Run an operation with its metrics: timed stage by stage, its model calls
 * counted, saved on the lesson (last five runs) and logged as one line.
 */
function launch(id: string, op: Op, signal: AbortSignal, body: (m: RunMetrics) => Promise<void>) {
  const m = newRun(op);
  void withRun(m, async () => {
    try {
      await body(m);
      finishRun(m, signal.aborted ? "cancelled" : "ok");
    } catch (e) {
      finishRun(m, signal.aborted ? "cancelled" : "failed");
      throw e;
    } finally {
      log.info("pipeline.metrics", { lesson: id, ...summarizeRun(m) });
      await store.update(id, (l) => ((l.runs = [...(l.runs ?? []), m].slice(-5)), l)).catch(() => undefined);
    }
  })
    .catch(() => undefined)
    .finally(() => end(id));
}

async function acquireSlot(id: string, signal: AbortSignal, onWait: (ahead: number) => Promise<void>) {
  if (state.queue.length >= MAX_QUEUE) throw new Busy("The render queue is full (" + MAX_QUEUE + " waiting). Try again in a few minutes.");
  state.queue.push(id);
  try {
    let last = -1;
    while (state.running >= RENDER_SLOTS || state.queue[0] !== id) {
      if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
      const ahead = state.queue.indexOf(id) + Math.max(0, state.running - RENDER_SLOTS + 1);
      if (ahead !== last) {
        last = ahead;
        await onWait(ahead);
      }
      await new Promise<void>((r) => {
        state.waiters.push(r);
        setTimeout(r, 3000);
      });
    }
    state.running++;
  } finally {
    state.queue = state.queue.filter((q) => q !== id);
  }
}

function releaseSlot() {
  state.running = Math.max(0, state.running - 1);
  for (const w of state.waiters.splice(0)) w();
}

const isAbort = (e: unknown) => (e as any)?.name === "AbortError";

// ---- stage reporting -------------------------------------------------------

async function stage(id: string, text: string, patch?: (l: Lesson) => void) {
  markStage(text);
  await store.update(id, (l) => {
    l.stage = text;
    l.log = [...l.log, { at: new Date().toISOString(), stage: text }].slice(-80);
    patch?.(l);
    return l;
  });
}

/** Restore the last stable status after a failed or cancelled step, keeping all earlier work. */
async function fail(id: string, e: unknown, what: string, signal?: AbortSignal) {
  // chat() reports an abort as "every model failed": trust the signal, not the error.
  const cancelled = isAbort(e) || Boolean(signal?.aborted);
  const message = cancelled ? what + " was cancelled." : publicError(e, what + " failed.");
  if (!cancelled) log.warn("pipeline.failed", { lesson: id, what, error: (e as any)?.message });
  await store.update(id, (l) => {
    l.status = l.video ? "ready" : l.plan ? "planned" : "failed";
    l.error = message;
    l.stage = "";
    l.log = [...l.log, { at: new Date().toISOString(), stage: message }].slice(-80);
    return l;
  });
}

/** Mark an operation as started (for resume after a restart), counting resumes. */
async function startRun(id: string, op: "plan" | "render", resume: boolean) {
  await store.update(id, (l) => {
    l.run = {
      id: randomBytes(6).toString("hex"),
      op,
      startedAt: resume && l.run?.op === op ? l.run.startedAt : new Date().toISOString(),
      resumes: resume && l.run?.op === op ? l.run.resumes + 1 : 0,
    };
    if (resume) l.log = [...l.log, { at: new Date().toISOString(), stage: "Resuming after a server restart" }].slice(-80);
    return l;
  });
}

// ---------------------------------------------------------------------------
// Plan
// ---------------------------------------------------------------------------

/**
 * Start planning. A new lesson whose prompt, options and attachments match an
 * earlier one reuses that storyboard; `fresh` (re-draft the storyboard) never
 * does. Identical lessons planned at the same moment share one model call.
 */
export function startPlan(id: string, attachments: Attachment[], opts: { fresh?: boolean; resume?: boolean } = {}) {
  const signal = begin(id, "plan");
  launch(id, "plan", signal, () => runPlan(id, attachments, signal, opts));
}

/** Failed maths checks per scene id (the ones a re-draft can fix). */
function mathFailures(checks: MathCheck[]) {
  const by = new Map<number, MathCheck[]>();
  for (const c of checks) {
    if (c.status !== "failed" || c.sceneId == null || !["algebra", "derivation", "domain"].includes(c.kind)) continue;
    by.set(c.sceneId, [...(by.get(c.sceneId) ?? []), c]);
  }
  return by;
}

/**
 * Everything a storyboard depends on: the request, the planner's own
 * instructions and models, and the planning mode. Quality is left out: it
 * changes how a storyboard is rendered, not what it says.
 */
export function planKey(prompt: string, options: RenderOptions, attachments: Attachment[]) {
  const { quality: _q, ...rest } = options;
  return hashOf("plan", VERSIONS.plan, PLAN_MODE, prompt.trim(), rest,
    attachments.map((a) => [a.name, a.mime, hashOf(a.data)]),
    hashOf(planSystemPrompt()), planChain().map((m) => m.id));
}

type PlanArtifact = { plan: Plan; planModel: string; brief: string | null };

/** Prompt -> storyboard with its maths checked and (bounded) repaired. */
async function producePlan(id: string, lesson: Lesson, attachments: Attachment[], signal: AbortSignal): Promise<PlanArtifact> {
  let brief = lesson.prompt;
  let reference: string | undefined;
  if (lesson.prompt.trim() && PLAN_MODE === "brief") {
    await stage(id, "Finding the key insight…");
    try {
      brief = (await enhancePrompt(lesson.prompt, lesson.options)).enhanced;
    } catch (e: any) {
      log.warn("pipeline.enhance_skipped", { lesson: id, error: e?.message });
    }
  } else if (lesson.prompt.trim() && !isAlreadyDetailed(lesson.prompt)) {
    // Reference material for the planner itself: no extra model call.
    await stage(id, "Looking up the definitions…");
    reference = (await searchDomainKnowledge(extractSearchQuery(lesson.prompt)).catch(() => null))?.content || undefined;
  }
  if (signal.aborted) throw new DOMException("Cancelled", "AbortError");

  await stage(id, "Writing the storyboard…", (l) => (l.brief = brief === l.prompt ? null : brief));
  const made = await makePlan({ prompt: brief, attachments, options: lesson.options, reference, signal });

  await stage(id, "Checking the mathematics…");
  let { plan, checks } = checkPlan(made.plan);
  let planModel = made.model;

  // Bounded, targeted repair: the failing scene, with the checker's diagnostics.
  const failing = [...mathFailures(checks).entries()].slice(0, MAX_MATH_REPAIRS);
  for (const [sceneId, fails] of failing) {
    const idx = plan.scenes.findIndex((s) => s.id === sceneId);
    if (idx === -1) continue;
    await stage(id, "Correcting the mathematics in scene " + (idx + 1) + "…");
    try {
      const note =
        "The automatic math check found errors in this scene. Fix the mathematics and keep everything else:\n" +
        fails.map((f) => "- " + f.title + (f.latex ? " [" + f.latex + "]" : "") + ": " + (f.detail ?? "")).join("\n");
      const redraft = await redraftScene({ plan, sceneIndex: idx, note, signal });
      const candidate = checkPlan({ ...plan, scenes: plan.scenes.map((s, i) => (i === idx ? redraft.scene : s)) });
      const before = fails.length;
      const after = mathFailures(candidate.checks).get(sceneId)?.length ?? 0;
      if (after < before) {
        plan = candidate.plan;
        checks = candidate.checks;
        planModel = made.model + " · maths corrected by " + redraft.model;
      }
    } catch (e: any) {
      if (isAbort(e) || signal.aborted) throw e;
      log.warn("pipeline.math_repair_failed", { lesson: id, scene: sceneId, error: e?.message });
    }
  }
  return { plan, planModel, brief: brief === lesson.prompt ? null : brief };
}

async function runPlan(id: string, attachments: Attachment[], signal: AbortSignal, opts: { fresh?: boolean; resume?: boolean }) {
  try {
    await startRun(id, "plan", Boolean(opts.resume));
    const lesson = await store.update(id, (l) => {
      l.status = "planning";
      l.error = null;
      return l;
    });

    const key = planKey(lesson.prompt, lesson.options, attachments);
    let made: PlanArtifact | null = opts.fresh ? null : await cacheGet<PlanArtifact>("plan", key);
    if (made) {
      await stage(id, "Reusing the storyboard made for this exact request…");
    } else {
      const job = once("plan", key, () => producePlan(id, lesson, attachments, signal));
      if (job.shared) await stage(id, "The same request is being planned already: sharing its storyboard…");
      try {
        made = await job.promise;
      } catch (e) {
        // The lesson we were sharing with was cancelled; ours was not.
        if (!job.shared || !isAbort(e) || signal.aborted) throw e;
        made = await producePlan(id, lesson, attachments, signal);
      }
      if (!job.shared) await cachePut("plan", key, made);
    }

    // Checks are recomputed (cheap, deterministic): a cached storyboard is held
    // to the current checker, never to the verdict it got when it was made.
    const { plan, checks } = checkPlan(made.plan);
    await store.update(id, (l) => {
      l.plan = plan;
      l.planModel = made!.planModel;
      l.brief = made!.brief;
      l.checks = checks;
      // A new storyboard invalidates what was rendered and asked about the old one.
      l.stale = Boolean(l.video);
      l.code = null;
      l.codeModel = null;
      l.codeSpec = null;
      l.review = null;
      l.quiz = null;
      l.status = "planned";
      l.stage = "";
      l.error = null;
      l.log = [...l.log, { at: new Date().toISOString(), stage: "Storyboard ready" }].slice(-80);
      return l;
    });
    markStage("Storyboard ready");
    log.info("pipeline.planned", { lesson: id, scenes: plan.scenes.length, model: made.planModel });
  } catch (e) {
    await fail(id, e, "Planning", signal);
    throw e;
  }
}

/** Re-draft one scene (learner's direction), re-check, save. Runs inline: one model call. */
export async function redraft(id: string, sceneIndex: number, note: string) {
  const signal = begin(id, "plan");
  try {
    const lesson = await store.read(id);
    if (!lesson.plan) throw new Error("This lesson has no storyboard yet.");
    const { scene, model } = await redraftScene({ plan: lesson.plan, sceneIndex, note, signal });
    const { plan, checks } = checkPlan({ ...lesson.plan, scenes: lesson.plan.scenes.map((s, i) => (i === sceneIndex ? scene : s)) });
    // The code is kept: the next render rewrites only this scene (lib/compose.ts).
    return await store.update(id, (l) => {
      l.plan = plan;
      l.checks = checks;
      l.stale = Boolean(l.video);
      l.planModel = (l.planModel ?? "") + " · scene " + (sceneIndex + 1) + " by " + model;
      l.error = null;
      return l;
    });
  } finally {
    end(id);
  }
}

// ---------------------------------------------------------------------------
// Render
// ---------------------------------------------------------------------------

/** "SceneN failed:\n..." blocks of a renderer error, by scene. */
function errorsByScene(error: string): Record<string, string> {
  const out: Record<string, string> = {};
  const parts = error.split(/^(\w+) failed:\n/m);
  for (let i = 1; i + 1 < parts.length; i += 2) out[parts[i]] = parts[i + 1].trim();
  // Timeouts are reported as "SceneN took longer than ...".
  for (const m of error.matchAll(/^(\w+) took longer than[^\n]*/gm)) out[m[1]] = out[m[1]] ?? m[0];
  return out;
}

/** Too slow to render: predicted by the check, or timed out in a real render. */
const isHeavy = (error: string) => /TOO HEAVY|took longer than/.test(error);

/**
 * The line that names an error, with the numbers taken out, so "the same
 * error again" can be recognised: "ValueError: operands could not be
 * broadcast…", "TOO HEAVY TO RENDER IN TIME", "NameError: name 'x'…".
 */
export function errorSignature(error: string): string {
  const lines = error.split("\n").map((l) => l.trim()).filter(Boolean);
  const heavy = lines.find((l) => /TOO HEAVY|took longer than/.test(l));
  const named = [...lines].reverse().find((l) => /^[A-Za-z_.]*(Error|Exception)\b.*:/.test(l) || /^[A-Za-z_]+Error\b/.test(l));
  const line = heavy ?? named ?? lines.find((l) => !/^(Scene\w* failed:|Traceback|File |\^|│|╭|╰)/.test(l)) ?? "unknown error";
  return line.replace(/\d+(\.\d+)?/g, "#").replace(/\s+/g, " ").slice(0, 140);
}

/** Append one step of the repair ladder to the lesson (kept short and capped). */
async function diagnose(id: string, plan: Plan, scene: string, step: string, detail: string, kind?: FailureKind) {
  await store.update(id, (l) => {
    l.diagnostics = [
      ...(l.diagnostics ?? []),
      { at: new Date().toISOString(), scene: scene === "all" ? "All scenes" : sceneLabel(plan, scene), step, detail: detail.slice(0, 800), ...(kind ? { kind } : {}) },
    ].slice(-60);
    return l;
  });
}

/** "Scene2" -> "Scene 2 (The algebra)". */
function sceneLabel(plan: Plan, name: string) {
  const i = plan.scenes.findIndex((s) => "Scene" + s.id === name);
  return i === -1 ? name : "Scene " + (i + 1) + (plan.scenes[i].title ? " (" + plan.scenes[i].title + ")" : "");
}

/** A failure in plain words, for the learner; the technical trail is in diagnostics. */
function explainFailure(plan: Plan, errors: Record<string, string>, raw = "") {
  if (!Object.keys(errors).length) {
    return "No scene could be rendered: " + (errorSignature(raw).replace(/#/g, "…") || "the renderer reported an error") + ".";
  }
  const parts = Object.entries(errors).map(([n, e]) =>
    isHeavy(e)
      ? sceneLabel(plan, n) + " was too heavy to render in time on this server."
      : sceneLabel(plan, n) + " kept crashing (" + errorSignature(e).replace(/#/g, "…") + ").",
  );
  const heavy = Object.values(errors).some(isHeavy);
  return (
    "No scene could be rendered. " + parts.join(" ") +
    (heavy ? " Try a shorter video, 2D instead of 3D, or Preview quality." : " Redraft that scene, or try again.")
  );
}

type Rung = { repairs: number; rewrites: number; scaled: boolean; last: string | null };

type Ctx = {
  id: string;
  plan: Plan;
  options: Lesson["options"];
  signal: AbortSignal;
  /** Persist the code as it evolves, so a failure still leaves something to inspect. */
  setCode: (code: string, model?: string) => Promise<void>;
  say: (text: string) => Promise<void>;
  /** Record a step of the repair ladder on the lesson. */
  note: (scene: string, step: string, detail: string, kind?: FailureKind) => Promise<void>;
  /** Per-scene repair budget, shared by every fixing pass of this run. */
  ladder: Record<string, Rung>;
};

async function renderCode(
  ctx: Ctx,
  code: string,
  opts: { lenient?: boolean; check?: boolean; only?: string[]; options?: RenderOptions } = {},
): Promise<RendererJob> {
  const started = Date.now();
  // A renderer restart forgets its jobs but keeps its caches: submit again, once.
  for (let attempt = 0; ; attempt++) {
    let jobId: string;
    try {
      jobId = await rendererStart(
        { code, options: opts.options ?? ctx.options, lenient: opts.lenient, check: opts.check, only: opts.only },
        ctx.signal,
      );
    } catch (e) {
      // A sandbox rejection is a failed job a repair can fix.
      if (e instanceof ScriptRejected) return { id: "", status: "error", error: e.message };
      throw e;
    }
    let lastMessage = "";
    try {
      const job = await waitForJob(jobId, {
        signal: ctx.signal,
        timeoutMs: RENDER_TIMEOUT_MS,
        onProgress: (job) => {
          if (!opts.check && job.message && job.message !== lastMessage) {
            lastMessage = job.message;
            void store.update(ctx.id, (l) => ((l.stage = job.message!), l)).catch(() => undefined);
          }
        },
      });
      recordRender(opts.check ? "check" : "render", Date.now() - started, job.stats);
      return job;
    } catch (e) {
      if (!(e instanceof UnknownJob) || attempt >= 1) throw e;
      await ctx.say("The renderer restarted; resubmitting (finished scenes come back from its cache)…");
    }
  }
}

/** Replace one scene class in a file. */
function withBlock(code: string, name: string, block: string) {
  const parts = splitScenes(code);
  if (!parts) return code;
  return parts.header + parts.blocks.map((b) => (b.name === name ? block : b.code)).join("");
}

/**
 * Check every scene and fix the ones that fail, until all of them run or the
 * fixing budget is spent. The check is fast (animations skipped, results
 * cached by code) and also predicts each scene's render time, so a scene too
 * heavy to render fails here, in seconds, rather than after a long render.
 *
 * Per scene, the ladder: a deterministic fix when the failure has one (too
 * heavy: shorten it); a targeted model repair with the exact error; if the
 * same error comes back, a rewrite from its storyboard with the error
 * history; then the scene is given up on and the others render without it.
 * Infrastructure failures (renderer unreachable) are never "repaired". After a
 * per-scene fix only the changed scenes are re-checked. A fix that breaks the
 * whole file is dropped and the last runnable version kept.
 */
async function makeEveryScenePass(
  ctx: Ctx,
  source: string,
  opts: { maxRounds?: number; deadline?: number } = {},
): Promise<{ code: string; failing: string[]; errors: Record<string, string> }> {
  const maxRounds = opts.maxRounds ?? MAX_FIX_ROUNDS;
  const deadline = opts.deadline ?? Date.now() + FIX_BUDGET_MS;
  let current = source;
  let runnable: { code: string; errors: Record<string, string> } | null = null;
  const history: Record<string, string> = {};
  const ladder = ctx.ladder;
  const givenUp = new Set<string>();
  let only: string[] | undefined;
  let failing: string[] = [];

  for (let round = 0; ; round++) {
    await ctx.say(round === 0 ? "Checking every scene runs and fits the render budget…" : "Re-checking " + (only?.join(", ") ?? "every scene") + "…");
    const res = await renderCode(ctx, current, { check: true, only });
    const text = res.error || res.logs || "unknown error";
    let errors = res.status === "done" ? {} : errorsByScene(text);
    const unrunnable = res.status !== "done" && (res.id === "" || Object.keys(errors).length === 0);
    if (unrunnable && classifyFailure(text) === "renderer_unavailable") {
      throw new Error("The renderer is unavailable: " + errorSignature(text).replace(/#/g, "…"));
    }
    if (unrunnable && runnable) {
      // The last fix broke the whole file: go back to the version that ran,
      // and rebuild its failing scenes from scratch rather than patch again.
      current = runnable.code;
      errors = runnable.errors;
      for (const n of Object.keys(errors)) {
        const rung = (ladder[n] ??= { repairs: 0, rewrites: 0, scaled: false, last: null });
        rung.repairs = Math.max(rung.repairs, REPAIR_ATTEMPTS);
      }
      only = undefined;
    } else if (!unrunnable) {
      // Scenes that were not re-checked keep their last result.
      const kept = only && runnable ? Object.entries(runnable.errors).filter(([n]) => !only!.includes(n)) : [];
      errors = { ...Object.fromEntries(kept), ...errors };
      runnable = { code: current, errors };
    }
    failing = Object.keys(errors);
    if (!failing.length && !unrunnable) return { code: current, failing: [], errors: {} };

    // Climb the ladder, scene by scene.
    const repair: string[] = [];
    const rewrite: string[] = [];
    const scaled: string[] = [];
    for (const n of failing) {
      if (givenUp.has(n)) continue;
      const e = errors[n];
      const kind = classifyFailure(e);
      const rung = (ladder[n] ??= { repairs: 0, rewrites: 0, scaled: false, last: null });
      const sig = errorSignature(e);
      const repeated = rung.last === sig;
      if (!repeated) await ctx.note(n, isHeavy(e) ? "too heavy" : "crashed", e.replace(/^\w+ failed:\n/, "").slice(0, 600), kind);
      rung.last = sig;
      history[n] = ((history[n] ? history[n] + "\n\n--- earlier attempt ---\n" : "") + e).slice(-6000);

      if (TRANSIENT.has(kind)) continue; // re-checked next round; nothing to fix in the code
      if ((kind === "too_heavy" || kind === "timeout") && !rung.scaled) {
        rung.scaled = true;
        const block = splitScenes(current)?.blocks.find((b) => b.name === n);
        const fix = block ? scaleHeavyScene(block.code, e) : null;
        if (fix) {
          current = withBlock(current, n, fix.code);
          scaled.push(n);
          recordRepair("deterministic");
          await ctx.note(n, "shortened", "Every animation scaled to " + Math.round(fix.scale * 100) + "% of its length to fit the render budget (no model call).");
          continue;
        }
      }
      const canRepair = rung.repairs < REPAIR_ATTEMPTS && !(repeated && rung.repairs > 0) && !(isHeavy(e) && rung.repairs > 0);
      if (canRepair) {
        repair.push(n);
      } else if (rung.rewrites < REWRITE_ATTEMPTS) {
        rewrite.push(n);
      } else {
        givenUp.add(n);
        await ctx.note(
          n,
          "gave up",
          "Still failing after " + rung.repairs + " repair" + (rung.repairs === 1 ? "" : "s") + " and " + rung.rewrites + " rewrite" + (rung.rewrites === 1 ? "" : "s") +
            (ctx.plan.scenes.length > 1 ? "; the other scenes render without it." : "."),
          kind,
        );
      }
    }
    if (!repair.length && !rewrite.length && !scaled.length && !unrunnable) break;
    if (round >= maxRounds || Date.now() > deadline) {
      for (const n of failing.filter((n) => !givenUp.has(n))) {
        await ctx.note(n, "gave up", "Out of repair time" + (ctx.plan.scenes.length > 1 ? "; the other scenes render without it." : "."));
      }
      break;
    }

    try {
      const headerBefore = splitScenes(current)?.header;
      if (unrunnable && !runnable) {
        // Nothing has run yet (syntax error, sandbox rule): repair the whole file.
        await ctx.say("Fixing the file: " + errorSignature(text).replace(/#/g, "…"));
        const fixed = await generateCode({ plan: ctx.plan, options: ctx.options, previousCode: current, error: text, signal: ctx.signal });
        recordRepair("model");
        current = fixed.code;
      } else {
        if (repair.length) {
          await ctx.say(
            (repair.some((n) => isHeavy(errors[n])) ? "Slimming " : "Repairing ") + repair.join(", ") + ": " +
              errorSignature(errors[repair[0]]).replace(/#/g, "…"),
          );
          const fixed = await generateCode({
            plan: ctx.plan,
            options: ctx.options,
            previousCode: current,
            error: repair.map((n) => n + " failed:\n" + errors[n]).join("\n\n"),
            signal: ctx.signal,
          });
          current = fixed.code;
          for (const n of repair) {
            ladder[n].repairs++;
            recordRepair("model");
            await ctx.note(n, "repaired", "Targeted repair " + ladder[n].repairs + " of " + REPAIR_ATTEMPTS + " applied.");
          }
        }
        if (rewrite.length) {
          await ctx.say("Rewriting " + rewrite.join(", ") + " from the storyboard (the last fix did not hold)…");
          const fixed = await generateCode({
            plan: ctx.plan,
            options: ctx.options,
            previousCode: current,
            rewrite: Object.fromEntries(rewrite.map((n) => [n, history[n]])),
            signal: ctx.signal,
          });
          current = fixed.code;
          for (const n of rewrite) {
            ladder[n].rewrites++;
            recordRepair("model");
            await ctx.note(n, "rewritten", "Rewritten from the storyboard (" + ladder[n].rewrites + " of " + REWRITE_ATTEMPTS + ").");
          }
        }
      }
      // Per-scene fixes leave the shared header alone: re-check only what changed.
      only = !unrunnable && splitScenes(current)?.header === headerBefore ? [...scaled, ...repair, ...rewrite] : undefined;
      await ctx.setCode(current);
    } catch (e) {
      if (isAbort(e) || ctx.signal.aborted) throw e;
      // Models unavailable: stop fixing and render what runs.
      await ctx.note("all", "gave up", "No model could write a fix: " + publicError(e, "model error").slice(0, 300));
      break;
    }
  }
  return { code: runnable?.code ?? current, failing, errors: runnable?.errors ?? {} };
}

/**
 * Review a finished render and polish the scenes that need it, up to
 * MAX_POLISH rounds. Only model-written scenes are reviewed: a templated
 * scene is deterministic, so its fix belongs in the template. A polished
 * scene that crashed, picked up new layout defects or scored lower is rolled
 * back. Polishing must never cost the learner a video they already had.
 */
async function reviewAndPolish(ctx: Ctx, original: string, done: RendererJob, reviewable: string[]) {
  await ctx.say("Reviewing " + (reviewable.length === ctx.plan.scenes.length ? "every scene" : reviewable.join(", ")) + "…");
  let first: ReviewResult;
  try {
    first = await reviewJob(done.id, ctx.plan, reviewable, ctx.signal);
  } catch (e) {
    if (isAbort(e) || ctx.signal.aborted) throw e;
    return { code: original, result: done, review: null as ReviewResult | null };
  }

  const latest = new Map(first.scenes.map((s) => [s.scene, s]));
  const outcome = new Map<string, "polished" | "kept">();
  const retired = new Set<string>();
  const summary = (): ReviewResult => ({
    ...first,
    scenes: first.scenes.map((s) => {
      const o = outcome.get(s.scene);
      return o ? { ...s, outcome: o, scoreAfter: o === "polished" ? latest.get(s.scene)!.score : null } : s;
    }),
  });

  let best = { code: original, result: done };
  for (let round = 1; round <= MAX_POLISH; round++) {
    const flagged = [...latest.values()].filter((s) => s.fix && !retired.has(s.scene));
    if (!flagged.length) break;

    await ctx.say("Polishing " + flagged.map((s) => s.scene).join(", ") + (round > 1 ? " (round " + round + ")" : "") + "…");
    let polished: CodeResult;
    try {
      polished = await generateCode({
        plan: ctx.plan,
        options: ctx.options,
        previousCode: best.code,
        feedback: Object.fromEntries(flagged.map((s) => [s.scene, s.issues.map((i) => "- " + i).join("\n")])),
        signal: ctx.signal,
      });
    } catch (e) {
      if (isAbort(e) || ctx.signal.aborted) throw e;
      break;
    }

    await ctx.say("Rendering the polished scenes…");
    const next = await renderCode(ctx, polished.code, { lenient: true }).catch((e) => {
      if (isAbort(e) || ctx.signal.aborted) throw e;
      return null;
    });
    if (!next || next.status !== "done") break;

    const names = flagged.map((s) => s.scene);
    let after: Map<string, SceneReview> | undefined;
    try {
      await ctx.say("Checking the polished scenes…");
      const again = await reviewJob(next.id, ctx.plan, names, ctx.signal);
      after = new Map(again.scenes.map((s) => [s.scene, s]));
    } catch (e) {
      if (isAbort(e) || ctx.signal.aborted) throw e;
    }
    // A polish must earn its place: fewer layout defects, or a higher score.
    const worse = flagged
      .filter((s) => {
        if (next.skipped?.some((x) => x.scene === s.scene)) return true;
        const audit = next.audit?.[s.scene]?.length ?? 0;
        if (audit > s.auditCount) return true;
        const a = after?.get(s.scene);
        if (s.score == null || a?.score == null) return false;
        return a.score < s.score || (a.score === s.score && audit === s.auditCount);
      })
      .map((s) => s.scene);
    const kept = names.filter((n) => !worse.includes(n));
    for (const n of worse) {
      retired.add(n);
      if (!outcome.has(n)) outcome.set(n, "kept");
    }
    if (!kept.length) break;

    let candidate = { code: polished.code, result: next };
    if (worse.length) {
      await ctx.say("Keeping the earlier version of " + worse.join(", ") + "…");
      const merged = spliceScenes(polished.code, best.code, worse);
      const final = await renderCode(ctx, merged, { lenient: true }).catch((e) => {
        if (isAbort(e) || ctx.signal.aborted) throw e;
        return null;
      });
      if (!final || final.status !== "done") break;
      candidate = { code: merged, result: final };
    }
    best = candidate;
    for (const n of kept) {
      outcome.set(n, "polished");
      latest.set(n, after?.get(n) ?? { ...latest.get(n)!, fix: false });
    }
  }
  return { ...best, review: summary() };
}

/** Time from the start of the render to the first watchable video, once per run. */
function firstVideo(started: number) {
  const m = currentRun();
  if (m) m.firstVideoMs ??= Date.now() - started;
}

/**
 * Start rendering. By default everything still valid is reused (checked code
 * for this exact storyboard, unchanged scenes); `fresh` asks the model for a
 * new take on every scene it writes (templated scenes are deterministic).
 */
export function startRender(id: string, opts: { resume?: boolean; fresh?: boolean } = {}) {
  const signal = begin(id, "render");
  launch(id, "render", signal, () => runRender(id, signal, opts));
}

async function runRender(id: string, signal: AbortSignal, opts: { resume?: boolean; fresh?: boolean }) {
  let slot = false;
  try {
    await startRun(id, "render", Boolean(opts.resume));
    const lesson = await store.update(id, (l) => {
      l.status = "rendering";
      l.error = null;
      l.diagnostics = [];
      return l;
    });
    if (!lesson.plan) throw new Error("This lesson has no storyboard yet.");
    const plan = lesson.plan;
    const started = Date.now();

    await acquireSlot(id, signal, (ahead) =>
      stage(id, ahead > 0 ? "Waiting for the renderer (" + ahead + " ahead)…" : "Starting…"),
    );
    slot = true;

    let spec: CodeSpec | null = null;
    const ctx: Ctx = {
      id,
      plan,
      options: lesson.options,
      signal,
      say: (text) => stage(id, text),
      setCode: async (code, model) => {
        await store.update(id, (l) => {
          l.code = code;
          if (model) l.codeModel = model;
          if (spec) l.codeSpec = spec;
          return l;
        });
      },
      note: (scene, step, detail, kind) => diagnose(id, plan, scene, step, detail, kind),
      ladder: {},
    };

    await ctx.say("Checking the renderer…");
    await assertRendererCurrent();

    // Code: a verified file for exactly this storyboard, else composed scene by scene.
    const codeKey = planCodeKey(plan, lesson.options);
    const verified = opts.fresh ? null : await cacheGet<{ code: string; spec: CodeSpec; model: string | null }>("code", codeKey);
    let source: string;
    if (verified) {
      await ctx.say("Reusing the checked code for this storyboard…");
      spec = verified.spec;
      source = verified.code;
      await ctx.setCode(source, verified.model ?? "cached");
    } else {
      await ctx.say("Directing the animation…");
      const composed = await composeCode({
        plan, options: lesson.options, previous: opts.fresh ? null : { code: lesson.code, spec: lesson.codeSpec }, signal, say: ctx.say,
      });
      spec = composed.spec;
      source = composed.code;
      const parts = [
        composed.templated.length ? composed.templated.length + " from templates" : "",
        composed.reused.length ? composed.reused.length + " unchanged" : "",
        composed.written.length ? composed.written.length + " by " + (composed.model ?? "the model") : "",
      ].filter(Boolean);
      await ctx.setCode(source, parts.join(" · "));
      if (composed.templated.length) {
        await ctx.note("all", "templates", composed.templated.join(", ") + " compiled from the storyboard by trusted templates (no model call).");
      }
    }

    const passed = await makeEveryScenePass(ctx, source);
    source = passed.code;
    await ctx.setCode(source);
    if (!passed.failing.length) {
      await cachePut("code", codeKey, { code: source, spec, model: (await store.read(id)).codeModel });
    }

    const total = plan.scenes.length;
    const still = passed.failing.length;
    if (still === total) {
      // Nothing passed the check: a full render would only fail the same way, slowly.
      throw new Error(explainFailure(plan, passed.errors));
    }

    if (DRAFT_FIRST && lesson.options.quality === "hd") {
      // A quick preview first: something to watch while the HD render runs.
      await ctx.say("Rendering a quick draft…");
      const draft = await renderCode(ctx, source, { lenient: true, options: { ...lesson.options, quality: "preview" } });
      if (draft.status === "done") {
        await storeRender(id, plan, source, draft, null, { final: false });
        firstVideo(started);
      }
    }

    await ctx.say(still ? "Rendering " + (total - still) + " of " + total + " scenes (" + still + " could not be fixed)…" : "Rendering all " + total + " scenes…");
    let result = await renderCode(ctx, source, { lenient: true });

    // Scenes that passed the check but failed the real render (usually a
    // render-time misprediction): one more rung each, within the same per-scene
    // budget, then render again. Scenes that already rendered come straight
    // back from the cache.
    const late: Record<string, string> =
      result.status === "done"
        ? Object.fromEntries((result.skipped ?? []).filter((x) => !passed.failing.includes(x.scene)).map((x) => [x.scene, x.error]))
        : errorsByScene(String(result.error ?? ""));
    if (Object.keys(late).length) {
      for (const [n, e] of Object.entries(late)) {
        await ctx.note(n, "failed at full render", e.replace(/^\w+ failed:\n/, "").slice(0, 600), classifyFailure(e));
      }
      try {
        await ctx.say("Fixing " + Object.keys(late).join(", ") + " (failed at full render)…");
        const again = await makeEveryScenePass(ctx, await fixLate(ctx, source, late), { maxRounds: 2, deadline: Date.now() + 4 * 60_000 });
        await ctx.say("Rendering the fixed scenes…");
        const second = await renderCode(ctx, again.code, { lenient: true });
        const before = result.status === "done" ? result.skipped?.length ?? 0 : Infinity;
        if (second.status === "done" && (second.skipped?.length ?? 0) < before) {
          source = again.code;
          result = second;
        }
      } catch (e) {
        if (isAbort(e) || signal.aborted) throw e;
      }
    }

    if (result.status !== "done") {
      await ctx.setCode(source);
      throw new Error(explainFailure(plan, errorsByScene(String(result.error ?? "")), String(result.error ?? "")));
    }

    // The video is the learner's now; review and polish can only upgrade it.
    const reviewable = Object.entries(spec?.scenes ?? {}).filter(([, s]) => s.source === "model").map(([n]) => n);
    const polishing = MAX_POLISH > 0 && Boolean(result.id) && reviewable.length > 0;
    await ctx.say("Saving the video…");
    await storeRender(id, plan, source, result, null, { final: !polishing });
    firstVideo(started);

    if (polishing) {
      const better = await reviewAndPolish(ctx, source, result, reviewable);
      await ctx.say("Saving the video…");
      await storeRender(id, plan, better.code, better.result, better.review, { final: true });
    }
    log.info("pipeline.rendered", { lesson: id, scenes: result.segments?.length ?? 0 });
  } catch (e) {
    await fail(id, e, "Rendering", signal);
    throw e;
  } finally {
    if (slot) releaseSlot();
  }
}

/**
 * Scenes that passed the check but failed the real render. The check would
 * pass them again (that is how they got through), so they are fixed here from
 * their real error, within the same per-scene budget: a timeout is shortened
 * deterministically if it still can be, otherwise rewritten lighter; a crash
 * gets a targeted repair. Scenes out of budget are left as they are.
 */
async function fixLate(ctx: Ctx, source: string, late: Record<string, string>) {
  const crashed: string[] = [];
  const rebuild: Record<string, string> = {};
  for (const [n, e] of Object.entries(late)) {
    const rung = (ctx.ladder[n] ??= { repairs: 0, rewrites: 0, scaled: false, last: null });
    if (isHeavy(e) && !rung.scaled) {
      rung.scaled = true;
      const block = splitScenes(source)?.blocks.find((b) => b.name === n);
      const fix = block ? scaleHeavyScene(block.code, e) : null;
      if (fix) {
        source = withBlock(source, n, fix.code);
        recordRepair("deterministic");
        await ctx.note(n, "shortened", "Every animation scaled to " + Math.round(fix.scale * 100) + "% of its length after the render ran out of time (no model call).");
        continue;
      }
    }
    if (!isHeavy(e) && rung.repairs < REPAIR_ATTEMPTS) crashed.push(n);
    else if (rung.rewrites < REWRITE_ATTEMPTS) {
      rebuild[n] = e + (isHeavy(e) ? "\nIt passed the quick check but ran out of time in the real render: make it about half as long and lighter." : "");
    }
  }
  if (crashed.length) {
    source = (await generateCode({
      plan: ctx.plan, options: ctx.options, previousCode: source, signal: ctx.signal,
      error: crashed.map((n) => n + " failed:\n" + late[n]).join("\n\n"),
    })).code;
    for (const n of crashed) {
      ctx.ladder[n].repairs++;
      recordRepair("model");
      await ctx.note(n, "repaired", "Targeted repair after the full render.");
    }
  }
  if (Object.keys(rebuild).length) {
    source = (await generateCode({ plan: ctx.plan, options: ctx.options, previousCode: source, signal: ctx.signal, rewrite: rebuild })).code;
    for (const n of Object.keys(rebuild)) {
      ctx.ladder[n].rewrites++;
      recordRepair("model");
      await ctx.note(n, "rewritten", "Rewritten lighter after the full render.");
    }
  }
  return source;
}

/**
 * Copy a finished video and its key frames into the lesson, then run the
 * render checks. A non-final store (a draft, or the video before polishing)
 * makes the video watchable while the operation goes on.
 */
async function storeRender(id: string, plan: Plan, code: string, job: RendererJob, review: ReviewResult | null, opts: { final: boolean }) {
  const tag = job.id.slice(0, 8);
  const videoName = "video-" + tag + ".mp4";
  const bytes = await store.saveStream(id, videoName, (await fetchJobFile(job.id, "video.mp4")).body!);

  const frames: { scene: string; file: string }[] = [];
  for (const frame of job.frames ?? []) {
    try {
      const name = "frame-" + tag + "-" + frame.scene + ".png";
      await store.saveStream(id, name, (await fetchJobFile(job.id, frame.file)).body!);
      frames.push({ scene: frame.scene, file: name });
    } catch {
      /* a missing key frame is cosmetic */
    }
  }

  const segments = job.segments ?? [];
  const duration = segments.length ? segments[segments.length - 1].start + segments[segments.length - 1].duration : null;
  const blocks = Object.fromEntries((splitScenes(code)?.blocks ?? []).map((b) => [b.name, b.code]));
  const skipped = job.skipped ?? [];
  const rendered = plan.scenes.map((s) => {
    const name = "Scene" + s.id;
    const seg = segments.find((x) => x.scene === name);
    return {
      scene: name,
      duration: seg?.duration ?? null,
      skipped: skipped.find((x) => x.scene === name)?.error,
      audit: job.audit?.[name] ?? [],
    };
  });

  let previous: string[] = [];
  await store.update(id, (l) => {
    previous = [l.video?.file, ...l.frames.map((f) => f.file)].filter((f): f is string => Boolean(f));
    const planChecks = l.checks.filter((c) => c.kind !== "render" && c.kind !== "correspondence" && !c.id.endsWith("-tex"));
    l.checks = [...planChecks, ...checkCorrespondence(plan, blocks), ...checkRender(plan, rendered, { bytes, duration })];
    l.code = code;
    l.video = { file: videoName, bytes, duration };
    l.segments = segments;
    l.frames = frames;
    l.skipped = skipped;
    l.stale = false;
    if (opts.final) {
      l.review = review;
      l.status = "ready";
      l.stage = "";
      l.error = null;
      l.run = null;
      l.log = [...l.log, { at: new Date().toISOString(), stage: "Video ready" }].slice(-80);
    } else {
      l.log = [...l.log, { at: new Date().toISOString(), stage: "First video ready; improving it" }].slice(-80);
    }
    return l;
  });
  // The new video is in place; the old one can go.
  for (const f of previous) {
    if (f !== videoName && !frames.some((x) => x.file === f)) {
      await import("node:fs/promises").then((fs) => fs.rm(store.filePath(id, f), { force: true })).catch(() => undefined);
    }
  }
  void store.prune();
}

// ---------------------------------------------------------------------------
// Alternative clip for an "I'm lost here" branch
// ---------------------------------------------------------------------------

export function startClip(id: string, branchId: string) {
  const signal = begin(id, "clip");
  launch(id, "clip", signal, () => runClip(id, branchId, signal));
}

async function setClip(id: string, branchId: string, clip: Branch["clip"]) {
  await store.update(id, (l) => {
    const b = l.branches.find((x) => x.id === branchId);
    if (b) b.clip = clip;
    return l;
  });
}

async function runClip(id: string, branchId: string, signal: AbortSignal) {
  let slot = false;
  try {
    const lesson = await store.read(id);
    const branch = lesson.branches.find((b) => b.id === branchId);
    if (!lesson.plan || !branch?.scene) throw new Error("This explanation has no scene to render.");
    // The alternative scene rendered alone, with the lesson's notation and style.
    const plan: Plan = { ...lesson.plan, scenes: [{ ...branch.scene, id: 1 }] };
    const say = (text: string) => {
      markStage(text);
      return setClip(id, branchId, { status: "rendering", stage: text });
    };

    await setClip(id, branchId, { status: "queued", stage: "Waiting for the renderer…" });
    await acquireSlot(id, signal, (ahead) =>
      setClip(id, branchId, { status: "queued", stage: ahead ? "Waiting for the renderer (" + ahead + " ahead)…" : "Starting…" }),
    );
    slot = true;

    const ctx: Ctx = {
      id, plan, options: { ...lesson.options, quality: "preview" }, signal, say,
      setCode: async () => undefined,
      note: async () => undefined,
      ladder: {},
    };
    await say("Directing the scene…");
    // A scene a template covers needs no model call here either.
    const composed = await composeCode({ plan, options: ctx.options, previous: null, signal });
    const passed = await makeEveryScenePass(ctx, composed.code, { deadline: Date.now() + 5 * 60_000 });
    if (passed.failing.length) throw new Error("The alternative scene did not run after its repair attempts.");
    await say("Rendering the scene…");
    const job = await renderCode(ctx, passed.code);
    if (job.status !== "done") throw new Error(String(job.error ?? "Render failed.").split("\n")[0]);

    const file = "clip-" + branchId + ".mp4";
    await store.saveStream(id, file, (await fetchJobFile(job.id, "video.mp4")).body!);
    await setClip(id, branchId, { status: "ready", file });
  } catch (e) {
    await setClip(id, branchId, {
      status: "failed",
      error: isAbort(e) || signal.aborted ? "Cancelled." : publicError(e, "The scene could not be rendered."),
    });
    throw e;
  } finally {
    if (slot) releaseSlot();
  }
}
