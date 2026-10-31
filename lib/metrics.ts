/**
 * What one pipeline run cost: time per stage, every model call (purpose,
 * model, latency, attempts, tokens when the provider reports them), cache
 * hits, repairs. Collected through AsyncLocalStorage, so a model call deep in
 * codegen is attributed to its run without threading a parameter through.
 * Saved on the lesson (last few runs) and logged as one line per run, so the
 * slowest stage of any lesson can be read off afterwards.
 */
import { AsyncLocalStorage } from "node:async_hooks";

export type ModelCall = {
  purpose: string;
  model: string | null;
  ms: number;
  ok: boolean;
  /** Models tried, including the one that answered. */
  attempts: number;
  promptChars: number;
  outputChars: number;
  promptTokens?: number;
  completionTokens?: number;
};

export type RunMetrics = {
  op: string;
  startedAt: string;
  ms: number | null;
  outcome: "ok" | "failed" | "cancelled" | null;
  /** Wall time per stage, in the order the stages ran. */
  stages: { stage: string; ms: number }[];
  modelCalls: ModelCall[];
  cache: Record<string, { hit: number; miss: number }>;
  /** Per-scene fixes: deterministic (no model) and model-written. */
  repairs: { deterministic: number; model: number };
  /** Renderer jobs: per-scene seconds and cache hits as the renderer reported them. */
  renders: { kind: "check" | "render"; ms: number; scenes: Record<string, { seconds: number; cached: boolean }> }[];
  firstVideoMs?: number;
};

const als = new AsyncLocalStorage<{ m: RunMetrics; mark: number; stage: string | null }>();

export function newRun(op: string): RunMetrics {
  return {
    op, startedAt: new Date().toISOString(), ms: null, outcome: null, stages: [], modelCalls: [],
    cache: {}, repairs: { deterministic: 0, model: 0 }, renders: [],
  };
}

export function withRun<T>(m: RunMetrics, fn: () => Promise<T>): Promise<T> {
  return als.run({ m, mark: Date.now(), stage: null }, fn);
}

export function currentRun(): RunMetrics | null {
  return als.getStore()?.m ?? null;
}

/** A new stage began: close the previous one's timer. */
export function markStage(stage: string) {
  const s = als.getStore();
  if (!s) return;
  const now = Date.now();
  if (s.stage !== null) s.m.stages.push({ stage: s.stage, ms: now - s.mark });
  s.stage = stage;
  s.mark = now;
}

/** Close the run: the last stage's timer, total time, outcome. */
export function finishRun(m: RunMetrics, outcome: RunMetrics["outcome"]) {
  const s = als.getStore();
  if (s && s.m === m && s.stage !== null) {
    m.stages.push({ stage: s.stage, ms: Date.now() - s.mark });
    s.stage = null;
  }
  m.ms = Date.now() - new Date(m.startedAt).getTime();
  m.outcome = outcome;
}

export function recordModelCall(call: ModelCall) {
  currentRun()?.modelCalls.push(call);
}

export function recordCache(kind: string, hit: boolean) {
  const m = currentRun();
  if (!m) return;
  const c = (m.cache[kind] ??= { hit: 0, miss: 0 });
  if (hit) c.hit++;
  else c.miss++;
}

export function recordRepair(kind: "deterministic" | "model") {
  const m = currentRun();
  if (m) m.repairs[kind]++;
}

export function recordRender(kind: "check" | "render", ms: number, scenes: Record<string, { seconds: number; cached: boolean }> = {}) {
  const m = currentRun();
  if (!m) return;
  m.renders.push({ kind, ms, scenes });
  for (const s of Object.values(scenes)) recordCache(kind === "check" ? "check" : "clip", s.cached);
}

/** One line for the logs: the totals, and the slowest stage. */
export function summarizeRun(m: RunMetrics) {
  const slowest = [...m.stages].sort((a, b) => b.ms - a.ms)[0] ?? null;
  return {
    op: m.op,
    ms: m.ms,
    outcome: m.outcome,
    firstVideoMs: m.firstVideoMs ?? null,
    modelCalls: m.modelCalls.length,
    modelMs: m.modelCalls.reduce((s, c) => s + c.ms, 0),
    tokens: m.modelCalls.reduce((s, c) => s + (c.promptTokens ?? 0) + (c.completionTokens ?? 0), 0),
    repairs: m.repairs,
    cache: m.cache,
    slowest,
  };
}
