/**
 * The pipeline's orchestration with the model and the renderer replaced by
 * fakes (no network, no Manim, no quota): what is reused, what is redone, how
 * far repairs go, and how a run survives a restart. The real pipeline, store,
 * artifact cache, composer and templates run unchanged.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Lesson } from "@/lib/lesson";
import type { Plan, Scene } from "@/lib/schema";

const h = vi.hoisted(() => {
  const fs = require("node:fs") as typeof import("node:fs");
  const os = require("node:os") as typeof import("node:os");
  const path = require("node:path") as typeof import("node:path");
  process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "slate-pipe-unit-"));
  process.env.POLISH_ROUNDS = "1";
  return {
    calls: [] as { kind: string; detail?: unknown }[],
    /** Per scene class: the error the check reports for this code, or null when it runs. */
    checkError: (_scene: string, _code: string): string | null => null,
    /** The plan the fake planner returns. */
    plan: null as unknown as Plan,
    planDelayMs: 0,
    /** Hang render jobs until aborted (for cancellation). */
    hang: false,
    /** Next waitForJob throws UnknownJob (renderer restarted). */
    forget: 0,
    lessonAtReview: null as Lesson | null,
    jobs: new Map<string, any>(),
    n: 0,
  };
});

vi.mock("@/lib/planner", () => ({
  makePlan: vi.fn(async () => {
    h.calls.push({ kind: "plan" });
    if (h.planDelayMs) await new Promise((r) => setTimeout(r, h.planDelayMs));
    return { plan: structuredClone(h.plan), model: "fake-planner", attempts: [] };
  }),
  redraftScene: vi.fn(async ({ plan, sceneIndex }: { plan: Plan; sceneIndex: number }) => {
    h.calls.push({ kind: "redraft" });
    return { scene: { ...plan.scenes[sceneIndex], narration: "redrafted " + Date.now() }, model: "fake-planner" };
  }),
}));

vi.mock("@/lib/scraper", () => ({
  searchDomainKnowledge: vi.fn(async () => ({ content: "", query: "", sourceCount: 0 })),
  extractSearchQuery: (p: string) => p,
}));

/** A model-written class: distinct per call, so a rewrite is visibly a new version. */
const cls = (name: string, threeD: boolean, tag: string) =>
  "class " + name + "(" + (threeD ? "Studio3DScene" : "StudioScene") + "):\n    def construct(self):\n        self.wait(1)  # " + tag + "\n\n\n";
const HEADER = "from manim import *\nfrom motionkit import *\n\nset_theme()\n\n\n";

vi.mock("@/lib/codegen", async () => {
  const { splitScenes } = await import("@/lib/scenes");
  let v = 0;
  return {
    generateCode: vi.fn(async (req: any) => {
      v++;
      const swap = (names: string[], tag: string) => {
        const parts = splitScenes(req.previousCode)!;
        return parts.header + parts.blocks.map((b) => (names.includes(b.name) ? b.code.replace(/# .*/, "# " + tag + v) : b.code)).join("");
      };
      if (req.write) {
        h.calls.push({ kind: "write", detail: req.write });
        const code = req.previousCode + req.write.map((n: string) => cls(n, false, "written" + v)).join("");
        return { code, model: "fake-coder", attempts: [], warnings: [] };
      }
      if (req.rewrite) {
        h.calls.push({ kind: "rewrite", detail: Object.keys(req.rewrite) });
        return { code: swap(Object.keys(req.rewrite), "rewritten"), model: "fake-coder", attempts: [], warnings: [] };
      }
      if (req.feedback) {
        h.calls.push({ kind: "polish", detail: Object.keys(req.feedback) });
        return { code: swap(Object.keys(req.feedback), "polished"), model: "fake-coder", attempts: [], warnings: [] };
      }
      if (req.error) {
        const names = [...String(req.error).matchAll(/^(\w+) failed:/gm)].map((m) => m[1]);
        h.calls.push({ kind: "repair", detail: names });
        return { code: swap(names, "repaired"), model: "fake-coder", attempts: [], warnings: [] };
      }
      h.calls.push({ kind: "code", detail: req.plan.scenes.map((s: Scene) => "Scene" + s.id) });
      const code = HEADER + req.plan.scenes.map((s: Scene) => cls("Scene" + s.id, s.threeD, "v" + v)).join("");
      return { code, model: "fake-coder", attempts: [], warnings: [] };
    }),
  };
});

vi.mock("@/lib/review", () => ({
  reviewJob: vi.fn(async (_job: string, _plan: Plan, only?: string[]) => {
    h.calls.push({ kind: "review", detail: only });
    const { read } = await import("@/lib/store");
    h.lessonAtReview = await read(currentId);
    return { scenes: [], model: "fake-critic" };
  }),
}));

vi.mock("@/lib/renderer", async () => {
  const { splitScenes } = await import("@/lib/scenes");
  class ScriptRejected extends Error {}
  class UnknownJob extends Error {}
  return {
    ScriptRejected,
    UnknownJob,
    assertRendererCurrent: vi.fn(async () => undefined),
    startRender: vi.fn(async (req: any) => {
      const id = "job" + ++h.n;
      const parts = splitScenes(req.code)!;
      const blocks = parts.blocks.filter((b) => !req.only || req.only.includes(b.name));
      h.calls.push({ kind: req.check ? "check" : "render", detail: blocks.map((b) => b.name) });
      const errors = blocks.map((b) => [b.name, h.checkError(b.name, b.code)] as const).filter(([, e]) => e);
      if (req.check) {
        h.jobs.set(id, errors.length
          ? { id, status: "error", error: errors.length + " of " + blocks.length + " scenes failed to render:\n\n" + errors.map(([n, e]) => n + " failed:\n" + e).join("\n\n") }
          : { id, status: "done", stats: Object.fromEntries(blocks.map((b) => [b.name, { seconds: 1, cached: false }])) });
      } else {
        const ok = blocks.filter((b) => !errors.some(([n]) => n === b.name));
        h.jobs.set(id, {
          id, status: ok.length ? "done" : "error",
          segments: ok.map((b, i) => ({ scene: b.name, start: i * 5, duration: 5 })),
          skipped: errors.map(([scene, error]) => ({ scene, error })),
          frames: [], audit: {}, sheets: [],
        });
      }
      return id;
    }),
    waitForJob: vi.fn(async (id: string, opts: { signal?: AbortSignal }) => {
      if (h.forget > 0) {
        h.forget--;
        throw new UnknownJob("The renderer no longer knows this job (it may have restarted).");
      }
      if (h.hang && !h.jobs.get(id)?.error) {
        // Like the real waitForJob: an abort that already happened counts too.
        await new Promise((_, reject) => {
          const stop = () => reject(new DOMException("Cancelled", "AbortError"));
          if (opts.signal?.aborted) stop();
          else opts.signal?.addEventListener("abort", stop);
        });
      }
      return h.jobs.get(id);
    }),
    fetchJobFile: vi.fn(async () => new Response("v".repeat(20_000))),
    fetchJob: vi.fn(),
    fetchJobImage: vi.fn(),
  };
});

const store = await import("@/lib/store");
const pipeline = await import("@/lib/pipeline");
const { PLANS } = await import("../bench/plans");

let currentId = "";

function blank(prompt: string, plan: Plan | null = null): Lesson {
  const now = new Date().toISOString();
  return {
    id: store.newId(), owner: "o".repeat(24), createdAt: now, updatedAt: now, shared: false, prompt,
    options: { aspect: "16:9", quality: "preview", seconds: 30, preset: "slate", level: "undergrad", space: "auto", approach: "intuition" },
    attachments: [], status: plan ? "planned" : "draft", stage: "", error: null, log: [], brief: null, plan, planModel: plan ? "test" : null,
    code: null, codeModel: null, checks: [], review: null, video: null, segments: [], frames: [], skipped: [], stale: false,
    branches: [], quiz: null, attempts: [],
  };
}

async function settled(id: string, ms = 10_000) {
  const end = Date.now() + ms;
  while (pipeline.isActive(id)) {
    if (Date.now() > end) throw new Error("still running");
    await new Promise((r) => setTimeout(r, 10));
  }
  return store.read(id);
}

const count = (kind: string) => h.calls.filter((c) => c.kind === kind).length;

/** The derivative storyboard with one 3D scene: two templated scenes, one the model must write. */
function mixedPlan(): Plan {
  const p = structuredClone(PLANS.derivative);
  p.scenes.push({ ...structuredClone(p.scenes[1]), id: 3, title: "In 3D", threeD: true, derivation: [], equations: [], frames: [] });
  return p;
}

async function rendered(plan: Plan) {
  const l = await store.create(blank("render " + Math.random(), plan));
  currentId = l.id;
  pipeline.startRender(l.id);
  return settled(l.id);
}

beforeEach(() => {
  h.calls.length = 0;
  h.checkError = () => null;
  h.plan = PLANS.derivative;
  h.planDelayMs = 0;
  h.hang = false;
  h.forget = 0;
  h.lessonAtReview = null;
});

describe("planning reuses what it can", () => {
  it("an identical request reuses the storyboard; a re-draft asks again", async () => {
    const a = await store.create(blank("why is d/dx x^2 = 2x"));
    pipeline.startPlan(a.id, []);
    expect((await settled(a.id)).status).toBe("planned");

    const b = await store.create(blank("why is d/dx x^2 = 2x"));
    pipeline.startPlan(b.id, []);
    const planned = await settled(b.id);
    expect(planned.status).toBe("planned");
    expect(planned.plan).toEqual((await store.read(a.id)).plan);
    expect(count("plan")).toBe(1);
    expect(planned.log.some((e) => /Reusing the storyboard/.test(e.stage))).toBe(true);

    pipeline.startPlan(b.id, [], { fresh: true });
    await settled(b.id);
    expect(count("plan")).toBe(2);
  });

  it("identical requests at the same moment share one model call", async () => {
    h.planDelayMs = 150;
    const a = await store.create(blank("concurrent prompt"));
    const b = await store.create(blank("concurrent prompt"));
    pipeline.startPlan(a.id, []);
    pipeline.startPlan(b.id, []);
    const [la, lb] = await Promise.all([settled(a.id), settled(b.id)]);
    expect([la.status, lb.status]).toEqual(["planned", "planned"]);
    expect(count("plan")).toBe(1);
  });

  it("records what the run cost", async () => {
    const a = await store.create(blank("metrics prompt"));
    pipeline.startPlan(a.id, []);
    const l = await settled(a.id);
    const run = l.runs!.at(-1)!;
    expect(run.op).toBe("plan");
    expect(run.outcome).toBe("ok");
    expect(run.stages.map((s) => s.stage)).toContain("Writing the storyboard…");
    expect(run.cache.plan).toEqual({ hit: 0, miss: 1 });
  });
});

describe("rendering does only the work that changed", () => {
  it("templated scenes need no model call; only the 3D scene is written", async () => {
    const l = await rendered(mixedPlan());
    expect(l.status).toBe("ready");
    expect(h.calls.filter((c) => c.kind === "code")).toEqual([{ kind: "code", detail: ["Scene3"] }]);
    expect(l.codeSpec!.scenes).toMatchObject({
      Scene1: { source: "template", kind: "graph" }, Scene2: { source: "template", kind: "derivation" }, Scene3: { source: "model" },
    });
    // Only the model's scene goes to the vision review.
    expect(h.calls.find((c) => c.kind === "review")?.detail).toEqual(["Scene3"]);
  });

  it("the same storyboard again reuses the checked code: no model call at all", async () => {
    await rendered(mixedPlan());
    h.calls.length = 0;
    const again = await rendered(mixedPlan());
    expect(again.status).toBe("ready");
    expect(count("code") + count("write") + count("repair") + count("rewrite")).toBe(0);
    expect(again.runs!.at(-1)!.cache.code).toEqual({ hit: 1, miss: 0 });
  });

  it("an edited scene is rewritten alone; the others are kept", async () => {
    const plan = mixedPlan();
    plan.scenes.push({ ...structuredClone(plan.scenes[2]), id: 4, title: "Also 3D" });
    const first = await rendered(plan);
    const before = first.code!;
    h.calls.length = 0;

    const edited = structuredClone(plan);
    edited.scenes[3].narration = "A different caption";
    await store.update(first.id, (l) => ((l.plan = edited), l));
    pipeline.startRender(first.id);
    const after = await settled(first.id);
    expect(after.status).toBe("ready");
    expect(h.calls.filter((c) => c.kind === "write")).toEqual([{ kind: "write", detail: ["Scene4"] }]);
    expect(count("code")).toBe(0);
    // Scene 3 is byte for byte the old class.
    const scene3 = (code: string) => code.slice(code.indexOf("class Scene3"), code.indexOf("class Scene4"));
    expect(scene3(after.code!)).toBe(scene3(before));
  });

  it("stores the video before the review, so the learner can watch while it polishes", async () => {
    const l = await rendered(mixedPlan());
    expect(h.lessonAtReview?.video).not.toBeNull();
    expect(h.lessonAtReview?.status).toBe("rendering");
    expect(l.status).toBe("ready");
    expect(l.runs!.at(-1)!.firstVideoMs).toBeGreaterThanOrEqual(0);
  });
});

describe("repairs are bounded and targeted", () => {
  it("a scene that keeps crashing gets one repair and one rewrite, then is given up on alone", async () => {
    h.checkError = (n) => (n === "Scene3" ? "Traceback (most recent call last):\nValueError: operands could not be broadcast" : null);
    const l = await rendered(mixedPlan());
    expect(count("repair")).toBe(1);
    expect(count("rewrite")).toBe(1);
    expect(h.calls.filter((c) => c.kind === "repair" || c.kind === "rewrite").every((c) => JSON.stringify(c.detail) === '["Scene3"]')).toBe(true);
    const steps = (l.diagnostics ?? []).filter((d) => d.scene.startsWith("Scene 3")).map((d) => d.step);
    expect(steps).toEqual(["crashed", "repaired", "rewritten", "gave up"]);
    expect(l.diagnostics!.find((d) => d.step === "crashed")!.kind).toBe("runtime");
    // The other scenes still made a video.
    expect(l.status).toBe("ready");
    expect(l.segments.map((s) => s.scene)).toEqual(["Scene1", "Scene2"]);
  });

  it("a too-heavy scene is shortened without a model call", async () => {
    h.checkError = (n, code) =>
      n === "Scene3" && !/time_scale/.test(code)
        ? "TOO HEAVY TO RENDER IN TIME: 20s of 3D animation is predicted to take ~250s on this server (limit 180s). Cut the scene to at most 16s of animation in total"
        : null;
    const l = await rendered(mixedPlan());
    expect(l.status).toBe("ready");
    expect(count("repair") + count("rewrite")).toBe(0);
    expect(l.code).toMatch(/class Scene3\(Studio3DScene\):\n {4}time_scale = 0\.72/);
    expect((l.diagnostics ?? []).map((d) => d.step)).toContain("shortened");
    expect(l.runs!.at(-1)!.repairs).toEqual({ deterministic: 1, model: 0 });
  });

  it("an unreachable renderer is reported, never 'repaired'", async () => {
    h.checkError = () => "x";
    const { startRender } = await import("@/lib/renderer");
    vi.mocked(startRender).mockImplementationOnce(async () => "gone");
    h.jobs.set("gone", { id: "gone", status: "error", error: "Cannot reach the renderer at http://renderer:8000: fetch failed" });
    const l = await rendered(mixedPlan());
    expect(l.status).toBe("planned");
    expect(l.error).toMatch(/renderer is unavailable/);
    expect(count("repair") + count("rewrite")).toBe(0);
  });

  it("a renderer restart mid-job is resubmitted, not failed", async () => {
    h.forget = 1;
    const l = await rendered(mixedPlan());
    expect(l.status).toBe("ready");
    expect(l.log.some((e) => /renderer restarted; resubmitting/.test(e.stage))).toBe(true);
  });
});

describe("recovery", () => {
  it("a render interrupted by a restart resumes once from the saved code", async () => {
    const done = await rendered(mixedPlan());
    h.calls.length = 0;
    // As a crash leaves it: still "rendering", the run recorded, nothing active.
    await store.update(done.id, (l) => {
      l.status = "rendering";
      l.run = { id: "x", op: "render", startedAt: new Date().toISOString(), resumes: 0 };
      return l;
    });
    await pipeline.reconcile(await store.read(done.id));
    expect(pipeline.isActive(done.id)).toBe(true);
    const after = await settled(done.id);
    expect(after.status).toBe("ready");
    expect(after.log.some((e) => e.stage === "Resuming after a server restart")).toBe(true);
    expect(count("code") + count("write")).toBe(0);
  });

  it("a second interruption of the same run is reported, not resumed again", async () => {
    const l = await store.create(blank("interrupted twice", mixedPlan()));
    await store.update(l.id, (x) => {
      x.status = "rendering";
      x.run = { id: "x", op: "render", startedAt: new Date().toISOString(), resumes: 1 };
      return x;
    });
    const after = await pipeline.reconcile(await store.read(l.id));
    expect(pipeline.isActive(l.id)).toBe(false);
    expect(after.status).toBe("planned");
    expect(after.error).toMatch(/interrupted/);
  });

  it("cancelling a render keeps the earlier video and says so", async () => {
    const done = await rendered(mixedPlan());
    h.hang = true;
    pipeline.startRender(done.id);
    await new Promise((r) => setTimeout(r, 50));
    expect(pipeline.cancel(done.id)).toBe(true);
    const after = await settled(done.id);
    expect(after.status).toBe("ready");
    expect(after.error).toMatch(/cancelled/);
    expect(after.video).not.toBeNull();
    expect(after.runs!.at(-1)!.outcome).toBe("cancelled");
  });
});
