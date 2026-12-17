/**
 * A lesson: one prompt's journey from brief to storyboard to video, plus what
 * the learner did with it (questions asked at a scene, practice answered).
 * Shared by server and client; persisted by lib/store.ts.
 */
import { z } from "zod";
import type { CodeSpec } from "./compose";
import type { MathCheck } from "./math/checks";
import type { RunMetrics } from "./metrics";
import type { Plan, RenderOptions, ReviewResult, DerivationStep, Scene } from "./schema";

/**
 * draft     created, nothing generated yet
 * planning  brief + storyboard being written
 * planned   storyboard ready to review, edit and render
 * rendering code written, checked and rendered
 * ready     video stored and playable
 * failed    the last operation failed; `error` says why, earlier work is kept
 */
export type LessonStatus = "draft" | "planning" | "planned" | "rendering" | "ready" | "failed";

export const BUSY: LessonStatus[] = ["planning", "rendering"];

export type Segment = { scene: string; start: number; duration: number };

export type ExplainMode = "intuitive" | "visual" | "steps" | "example";

export const EXPLAIN_MODES: { value: ExplainMode; label: string; hint: string }[] = [
  { value: "intuitive", label: "Explain intuitively", hint: "The idea behind the step, in plain words" },
  { value: "visual", label: "Show it visually", hint: "A different picture of the same idea" },
  { value: "steps", label: "Walk through every step", hint: "No step skipped, each one justified" },
  { value: "example", label: "Give me a simpler example", hint: "The same move on easier numbers" },
];

export type QuizChoice = { text: string; correct: boolean; feedback: string; misconception: string };

export type QuizQuestion = {
  id: string;
  kind: "conceptual" | "application" | "misconception" | "practice";
  /** Scene the question is about: wrong answers link back to it. */
  sceneId: number | null;
  prompt: string;
  choices: QuizChoice[];
  explanation: string;
  /** LaTeX equation that the correct answer rests on, tested by Math Checks. */
  claim: string;
  check: { status: MathCheck["status"]; detail: string } | null;
};

export type QuizAttempt = { questionId: string; choice: number; correct: boolean; at: string };

/**
 * An "I'm lost here" answer. Attached to its scene, never replacing it: the
 * learner can switch between the original and every alternative.
 */
export type Branch = {
  id: string;
  sceneId: number;
  /** Seconds into the scene when the learner stopped. */
  at: number | null;
  mode: ExplainMode;
  question: string;
  createdAt: string;
  title: string;
  /** Paragraphs; inline maths in $...$. */
  body: string[];
  steps: DerivationStep[];
  checks: MathCheck[];
  /** A quick check of the new explanation. */
  check: QuizQuestion | null;
  model: string;
  /** "Show it visually": an alternative scene, rendered on request. */
  scene: Scene | null;
  clip: { status: "queued" | "rendering" | "ready" | "failed"; file?: string; error?: string; stage?: string } | null;
};

type LessonEvent = { at: string; stage: string };

/**
 * One step of the render's repair ladder: what a scene hit and what was done
 * about it. Shown under a failure so it can be understood, not just retried.
 */
export type Diagnostic = {
  at: string;
  scene: string;
  /** "crashed", "too heavy", "repaired", "shortened", "rewritten", "gave up", "failed at full render". */
  step: string;
  detail: string;
  /** The failure's class (lib/failures.ts), on failure steps. */
  kind?: string;
};

export type Lesson = {
  id: string;
  owner: string;
  createdAt: string;
  updatedAt: string;
  shared: boolean;

  prompt: string;
  options: RenderOptions;
  attachments: { name: string; mime: string; size: number }[];

  status: LessonStatus;
  /** What is happening now, in words, from real pipeline events. */
  stage: string;
  error: string | null;
  log: LessonEvent[];
  /** The last render's repair ladder (absent on lessons from before it existed). */
  diagnostics?: Diagnostic[];

  brief: string | null;
  plan: Plan | null;
  planModel: string | null;
  code: string | null;
  codeModel: string | null;
  /** Which storyboard scene each class of `code` was made from, and how (lib/compose.ts). */
  codeSpec?: CodeSpec | null;
  checks: MathCheck[];
  review: ReviewResult | null;

  video: { file: string; bytes: number; duration: number | null } | null;
  segments: Segment[];
  frames: { scene: string; file: string }[];
  /** Scenes the last render had to drop. */
  skipped: { scene: string; error: string }[];
  /** The storyboard changed after the video was rendered: the video no longer matches it. */
  stale: boolean;

  branches: Branch[];
  quiz: { questions: QuizQuestion[]; model: string; createdAt: string } | null;
  attempts: QuizAttempt[];

  /** Started as a remix of another lesson, opened through this share link (lib/gallery.ts). */
  remixOf?: { token: string; title: string } | null;

  /** The operation in progress (or last started): lets a restarted server resume it once. */
  run?: { id: string; op: "plan" | "render"; startedAt: string; resumes: number } | null;
  /** What the last few operations cost, stage by stage (lib/metrics.ts). */
  runs?: RunMetrics[];
};

/** What the history list needs, without the plan and code. */
export type LessonSummary = Pick<Lesson, "id" | "createdAt" | "updatedAt" | "status" | "prompt"> & {
  title: string;
  scenes: number;
  hasVideo: boolean;
  thumb: string | null;
  /** Video length in seconds, when there is a video. */
  duration: number | null;
  /** Math Checks on the lesson, by outcome. */
  checks: { passed: number; failed: number };
  shared: boolean;
};

export function summarizeLesson(l: Lesson): LessonSummary {
  return {
    id: l.id,
    createdAt: l.createdAt,
    updatedAt: l.updatedAt,
    status: l.status,
    prompt: l.prompt,
    title: l.plan?.title ?? (l.prompt.slice(0, 80) || "Untitled lesson"),
    scenes: l.plan?.scenes.length ?? 0,
    hasVideo: Boolean(l.video),
    thumb: l.frames[0]?.file ?? null,
    duration: l.video?.duration ?? null,
    checks: {
      passed: (l.checks ?? []).filter((c) => c.status === "passed").length,
      failed: (l.checks ?? []).filter((c) => c.status === "failed").length,
    },
    shared: Boolean(l.shared),
  };
}

/** What a viewer who is not the owner may see (a shared lesson): no code, no history. */
export function publicView(l: Lesson) {
  const { owner: _owner, code: _code, attempts: _attempts, runs: _runs, codeSpec: _spec, ...rest } = l;
  return { ...rest, code: null, attempts: [] as QuizAttempt[] };
}

export type LessonView = Omit<Lesson, "owner"> & { isOwner: boolean; active: boolean; queue: number | null };

/** Planned length of a scene: where its last beat ends. */
export function plannedSeconds(scene: Scene) {
  return scene.frames.reduce((m, f) => Math.max(m, f.t + f.duration), 0);
}

/**
 * The beat on screen at `at` seconds into the rendered clip. The storyboard's
 * timings are plans, so the moment is scaled by the clip's real length.
 */
export function beatAt(scene: Scene, at: number | null, clipSeconds: number | null) {
  if (at == null || !scene.frames.length) return null;
  const planned = plannedSeconds(scene) || 1;
  const t = clipSeconds ? (at / clipSeconds) * planned : at;
  const sorted = [...scene.frames].sort((a, b) => a.t - b.t);
  return [...sorted].reverse().find((f) => f.t <= t) ?? sorted[0];
}

export const LESSON_ID = /^[A-Za-z0-9_-]{12}$/;
export const FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/;

export const AttachmentInput = z.object({
  name: z.string().max(200),
  mime: z.string().max(100),
  data: z.string().max(5_000_000),
});
