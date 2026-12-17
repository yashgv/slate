/**
 * The whole lesson pipeline against a REAL renderer, with only the model API
 * stubbed (no quota spent): plan -> Math Checks -> code -> check every scene
 * -> render -> review -> store the video -> render checks -> ready.
 *
 *   docker run -d -p 8765:8000 -e RENDERER_TOKEN=tok slate-renderer
 *   SLATE_RENDERER_TEST=http://localhost:8765 npx vitest run tests/pipeline.integration.test.ts
 *
 * Skipped unless SLATE_RENDERER_TEST is set.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { Lesson } from "@/lib/lesson";

const RENDERER = process.env.SLATE_RENDERER_TEST;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "slate-pipe-"));
Object.assign(process.env, {
  DATA_DIR: dir,
  RENDERER_URL: RENDERER ?? "http://127.0.0.1:1",
  RENDERER_TOKEN: process.env.SLATE_RENDERER_TOKEN ?? "tok",
  OPENROUTER_API_KEY: "test-key-not-real",
  GEMINI_API_KEY: "",
  GOOGLE_API_KEY: "",
  LLM_PROVIDER: "openrouter",
  POLISH_ROUNDS: "1",
});

const CODE = String.raw`from manim import *
from motionkit import *
import numpy as np
import math

set_theme(background="#0f141a", palette=["#7dd3fc", "#fbbf24", "#f472b6", "#4ade80"])
X, H, TAN = accent(0), accent(1), accent(2)
NOTATION = {"x": X, "h": H}

f = lambda x: x ** 2


class Scene1(StudioScene):
    def construct(self):
        self.header("Secants become a tangent")
        axes = plane_axes(x_range=(0, 3, 1), y_range=(0, 9, 3), numbers=True).to_edge(LEFT, buff=0.7)
        self.play(Create(axes), run_time=0.8)
        self.trace(axes, f, color=X, run_time=1.2)
        h = ValueTracker(1.5)
        sec = secant_line(axes, f, 1.0, h, color=TAN)
        self.play(Create(sec[0]), pop_in(sec[1]), pop_in(sec[2]))
        self.caption("Slide h toward 0.")
        self.play(h.animate.set_value(0.05), run_time=1.5)


class Scene2(StudioScene):
    def construct(self):
        self.header("The algebra")
        result = self.derive(
            r"\frac{(1+h)^2-1}{h}",
            r"\frac{2h+h^2}{h}",
            r"2+h",
            colors=NOTATION,
        )
        self.caption("As h goes to 0, the slope is 2.")
        self.wait(0.5)
`;

const PLAN = {
  title: "Why the derivative of x^2 is 2x",
  story: "How steep is a parabola at a point? Secants approach the tangent; the algebra confirms the slope.",
  insight: "The derivative is the limit of secant slopes.",
  notation: [{ symbol: "h", meaning: "the step between the two points", color: "#fbbf24" }],
  style: { background: "#0f141a", palette: ["#7dd3fc", "#fbbf24", "#f472b6", "#4ade80"], font: "sans-serif" },
  scenes: [
    {
      id: 1, title: "Secants", goal: "See secant lines approach the tangent", visual: "A secant swinging into a tangent",
      narration: "Slide h toward 0.", equations: [], threeD: false,
      objects: [{ id: "graph", type: "Graph", content: "f(x) = x^2 on [0, 3]", color: "#7dd3fc", position: "LEFT" }],
      frames: [
        { t: 0, action: "Trace", targets: ["graph"], duration: 2, detail: "trace the parabola" },
        { t: 2, action: "Track", targets: ["graph"], duration: 3, detail: "h shrinks from 1.5 to 0.05 and the secant swings into the tangent" },
      ],
      look: { glow: false, emphasis: "" }, derivation: [],
      interactive: {
        kind: "function", expr: "x^2",
        params: [
          { name: "a", label: "point", min: 0, max: 3, step: 0.01, value: 1 },
          { name: "h", label: "step", min: 0.01, max: 1.5, step: 0.01, value: 1 },
        ],
        x: [0, 3], y: null, point: "a", tangent: true, secant: "h", bounds: null, n: "", matrix: null, prompt: "Shrink h.",
      },
    },
    {
      id: 2, title: "The algebra", goal: "Compute the limit of the secant slope", visual: "The quotient simplifying",
      narration: "As h goes to 0, the slope is 2.", threeD: false, objects: [],
      equations: [String.raw`\frac{(1+h)^2-1}{h}`, String.raw`\frac{2h+h^2}{h}`, "2+h"],
      frames: [{ t: 0, action: "Derive", targets: [], duration: 4, detail: "simplify the quotient step by step" }],
      look: { glow: false, emphasis: "" },
      derivation: [
        { latex: String.raw`\frac{(1+h)^2-1}{h}`, relation: "start", why: "" },
        { latex: String.raw`\frac{2h+h^2}{h}`, relation: "equals", why: "expand the square" },
        { latex: "2+h", relation: "equals", why: "cancel h" },
      ],
      interactive: null,
    },
  ],
};

const calls: string[] = [];
const realFetch = globalThis.fetch;

/** What the fake coder writes, per test: the first file, then each repair and rewrite. */
type Scenario = { initial: string; repair: (n: number) => string; rewrite: (n: number) => string };
let scenario: Scenario | null = null;
const counts = { repair: 0, rewrite: 0 };

const HEADER = CODE.slice(0, CODE.indexOf("class Scene1"));
const LIGHT_SCENE1 = CODE.slice(CODE.indexOf("class Scene1"), CODE.indexOf("class Scene2"));
/** Runs fine, but an orbiting 3D surface for 30 s costs far more than the test renderer's budget. */
const HEAVY_SCENE1 = String.raw`class Scene1(Studio3DScene):
    def construct(self):
        ax = axes3d(x_range=(-2, 2, 1), y_range=(-2, 2, 1), z_range=(-4, 4, 2), size=5.5)
        surf = surface_plot(ax, lambda x, y: x * x - y * y, resolution=16)
        self.add(ax, surf)
        for k in range(6):
            self.add(point3d(ax, (k / 3 - 1, 0, 0)))
        self.orbit(30, rate=0.2)


`;
const crashing = (n: number) => String.raw`class Scene1(StudioScene):
    def construct(self):
        # attempt ${n}
        self.header("Broken")
        raise ValueError("operands could not be broadcast together with shapes (${70 + n},3) (80,3)")


`;

/** The model API, answered locally by role (from each prompt's first line). */
function fakeModel(body: any): string {
  const system = String(body.messages?.find((m: any) => m.role === "system")?.content ?? "");
  const user = String(body.messages?.find((m: any) => m.role === "user")?.content ?? "");
  if (system.includes("head writer")) return (calls.push("enhance"), "Brief: secants approaching the tangent of x^2 at x = 1.");
  if (system.includes("fixing ONE scene class")) {
    calls.push("repair");
    return "```python\n" + scenario!.repair(++counts.repair) + "\n```";
  }
  if (system.includes("master Manim") && user.includes("AGAIN, from scratch")) {
    calls.push("rewrite");
    return "```python\n" + scenario!.rewrite(++counts.rewrite) + "\n```";
  }
  if (system.includes("master Manim")) return (calls.push("code"), "```python\n" + (scenario?.initial ?? CODE) + "\n```");
  if (system.includes("finishing director")) {
    calls.push("review");
    return JSON.stringify({ scenes: [1, 2].map((n) => ({ scene: "Scene" + n, score: 9, fix: false, issues: [] })) });
  }
  if (system.includes("storyboard explainer videos")) return (calls.push("plan"), JSON.stringify(PLAN));
  calls.push("other");
  throw new Error("unexpected model call: " + system.slice(0, 80));
}

vi.stubGlobal("fetch", async (input: any, init?: any) => {
  const url = String(input?.url ?? input);
  if (url.startsWith("https://openrouter.ai/api/v1/chat/completions")) {
    const text = fakeModel(JSON.parse(init.body));
    return new Response(JSON.stringify({ choices: [{ message: { content: text }, finish_reason: "stop" }] }), { status: 200 });
  }
  if (url.startsWith("https://openrouter.ai/") || url.startsWith("https://s.jina.ai/") || url.includes("googleapis.com")) {
    return new Response("offline in tests", { status: 503 });
  }
  return realFetch(input, init);
});

const store = await import("@/lib/store");
const pipeline = await import("@/lib/pipeline");

async function until(id: string, done: (l: Lesson) => boolean, ms: number) {
  const end = Date.now() + ms;
  for (;;) {
    const l = await store.read(id);
    if (done(l)) return l;
    if (Date.now() > end) throw new Error("timed out; last stage: " + l.stage + " / " + l.status + " / " + l.error);
    await new Promise((r) => setTimeout(r, 1000));
  }
}

describe.skipIf(!RENDERER)("lesson pipeline against a real renderer", () => {
  let id = "";

  it("plans and checks a lesson", async () => {
    const now = new Date().toISOString();
    const lesson = await store.create({
      id: store.newId(), owner: "o".repeat(24), createdAt: now, updatedAt: now, shared: false,
      prompt: "why is the derivative of x^2 equal to 2x",
      options: { aspect: "16:9", quality: "preview", seconds: 30, preset: "slate", level: "undergrad", space: "auto", approach: "derivation" },
      attachments: [], status: "draft", stage: "", error: null, log: [], brief: null, plan: null, planModel: null, code: null,
      codeModel: null, checks: [], review: null, video: null, segments: [], frames: [], skipped: [], stale: false, branches: [],
      quiz: null, attempts: [],
    });
    id = lesson.id;
    pipeline.startPlan(id, []);
    // Wait for the run itself to end too: the status flips before the job releases the lesson.
    const planned = await until(id, (l) => l.status !== "draft" && l.status !== "planning" && !pipeline.isActive(id), 60_000);
    expect(planned.status).toBe("planned");
    expect(planned.plan?.scenes).toHaveLength(2);
    // The derivation was checked link by link, and passed.
    const derivation = planned.checks.filter((c) => c.kind === "derivation");
    expect(derivation.map((c) => c.status)).toEqual(["passed", "passed"]);
    expect(planned.plan?.scenes[0].interactive?.kind).toBe("function");
  }, 90_000);

  it("renders, stores the video, and checks what was rendered", async () => {
    pipeline.startRender(id);
    const ready = await until(id, (l) => l.status !== "rendering" && !pipeline.isActive(id), 420_000);
    expect(ready.error).toBeNull();
    expect(ready.status).toBe("ready");
    expect(ready.segments.map((s) => s.scene)).toEqual(["Scene1", "Scene2"]);
    expect(ready.video!.bytes).toBeGreaterThan(10_000);
    expect(fs.statSync(store.filePath(id, ready.video!.file)).size).toBe(ready.video!.bytes);
    expect(ready.frames.length).toBe(2);
    const render = ready.checks.filter((c) => c.kind === "render");
    expect(render.every((c) => c.status === "passed")).toBe(true);
    expect(ready.checks.find((c) => c.kind === "correspondence")?.status).toBe("passed");
    expect(ready.log.some((e) => e.stage === "Video ready")).toBe(true);
    // Both scenes are covered by trusted templates: no model wrote any code.
    expect(Object.values(ready.codeSpec!.scenes).map((s) => s.source)).toEqual(["template", "template"]);
    expect(calls).not.toContain("code");
  }, 450_000);

  it("renders the same storyboard again from the caches", async () => {
    const started = Date.now();
    pipeline.startRender(id);
    const again = await until(id, (l) => l.status !== "rendering" && !pipeline.isActive(id), 120_000);
    expect(again.status).toBe("ready");
    const run = again.runs!.at(-1)!;
    expect(run.cache.code).toEqual({ hit: 1, miss: 0 });
    expect(run.cache.clip).toEqual({ hit: 2, miss: 0 });
    console.log("warm re-render in", Math.round((Date.now() - started) / 100) / 10, "s");
  }, 150_000);

  it("cancels a render and keeps the video it already had", async () => {
    // A changed caption: scene 2 has to be checked and rendered for real, so there is something to cancel.
    await store.update(id, (l) => ((l.plan!.scenes[1].narration = "Cancel me before I render."), l));
    pipeline.startRender(id);
    await new Promise((r) => setTimeout(r, 1500));
    expect(pipeline.cancel(id)).toBe(true);
    const after = await until(id, (l) => l.status !== "rendering" && !pipeline.isActive(id), 60_000);
    expect(after.status).toBe("ready");
    expect(after.error).toMatch(/cancelled/i);
    expect(after.video).not.toBeNull();
  }, 90_000);
});

/**
 * The repair ladder. Run the renderer with a small budget so a heavy scene is
 * caught by the check:  -e RENDER_TIMEOUT=90 -e HEAVY_AT=0.5
 */
describe.skipIf(!RENDERER)("repair ladder against a real renderer", () => {
  /**
   * A one-scene lesson the model must write (no interactive model, so no
   * template). Each test gets its own storyboard: the same storyboard would
   * rightly reuse the code a previous test got through the check.
   */
  async function plannedLesson(narration: string) {
    const now = new Date().toISOString();
    const plan = { ...PLAN, scenes: [{ ...PLAN.scenes[0], narration, interactive: null }] };
    const { parsePlan } = await import("@/lib/schema");
    return store.create({
      id: store.newId(), owner: "o".repeat(24), createdAt: now, updatedAt: now, shared: false, prompt: "ladder",
      options: { aspect: "16:9", quality: "preview", seconds: 30, preset: "slate", level: "undergrad", space: "auto", approach: "intuition" },
      attachments: [], status: "planned", stage: "", error: null, log: [], brief: null, plan: parsePlan(plan), planModel: "test",
      code: null, codeModel: null, checks: [], review: null, video: null, segments: [], frames: [], skipped: [], stale: false,
      branches: [], quiz: null, attempts: [],
    });
  }

  // The ladder for a too-heavy scene: shorten it deterministically (motionkit time_scale,
  // no model call) when that brings it within budget; otherwise one targeted model repair.
  // Which rung applies depends on the renderer's budget (RENDER_TIMEOUT, HEAVY_AT).
  it("catches a too-heavy scene in the check, fixes it on a rung of the repair ladder, and renders", async () => {
    scenario = { initial: HEADER + HEAVY_SCENE1, repair: () => LIGHT_SCENE1, rewrite: () => LIGHT_SCENE1 };
    counts.repair = counts.rewrite = 0;
    calls.length = 0;
    const lesson = await plannedLesson("Slide h toward 0 (heavy case).");
    const started = Date.now();
    pipeline.startRender(lesson.id);
    const done = await until(lesson.id, (l) => l.status !== "rendering" && !pipeline.isActive(lesson.id), 300_000);
    expect(done.error).toBeNull();
    expect(done.status).toBe("ready");
    const steps = (done.diagnostics ?? []).map((d) => d.step);
    expect(steps[0]).toBe("too heavy");
    expect(done.diagnostics![0].detail).toMatch(/TOO HEAVY TO RENDER IN TIME: \d+s of 3D animation .* at most \d+s/);
    // Fixed on a rung of the ladder (which one depends on the machine's speed), and rendered.
    expect(steps.some((s) => s === "shortened" || s === "repaired" || s === "rewritten")).toBe(true);
    expect(steps).not.toContain("gave up");
    console.log("heavy -> slimmed -> rendered in", Math.round((Date.now() - started) / 1000), "s");
  }, 330_000);

  it("escalates a repeating crash instead of repeating the fix, then stops without a full render", async () => {
    scenario = { initial: HEADER + crashing(0), repair: crashing, rewrite: (n) => crashing(100 + n) };
    counts.repair = counts.rewrite = 0;
    calls.length = 0;
    const lesson = await plannedLesson("Slide h toward 0 (crash case).");
    const started = Date.now();
    pipeline.startRender(lesson.id);
    const done = await until(lesson.id, (l) => l.status !== "rendering" && !pipeline.isActive(lesson.id), 180_000);
    const seconds = (Date.now() - started) / 1000;
    expect(done.status).toBe("planned");
    expect(done.error).toMatch(/kept crashing \(ValueError: operands could not be broadcast/);
    // One repair; the same error again goes straight to a rewrite (REPAIR_ATTEMPTS = REWRITE_ATTEMPTS = 1); then it gives up.
    expect(calls.filter((c) => c === "repair")).toHaveLength(1);
    expect(calls.filter((c) => c === "rewrite")).toHaveLength(1);
    expect((done.diagnostics ?? []).map((d) => d.step)).toEqual(["crashed", "repaired", "rewritten", "gave up"]);
    // No full render was attempted: nothing passed the check.
    expect(done.log.some((e) => /^Rendering/.test(e.stage))).toBe(false);
    console.log("repeating crash settled in", Math.round(seconds), "s");
  }, 200_000);
});
