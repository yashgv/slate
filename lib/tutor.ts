/**
 * The tutor: "I'm lost here" explanations and the understanding check.
 *
 * Both are grounded in the lesson itself, not a chat history: the model gets
 * the one scene the learner is stuck on (its goal, formulas, derivation and
 * the beat that was playing when they paused), the lesson's notation, and the
 * neighbouring scene titles. Nothing else, so prompts stay small and answers
 * stay on the scene. Every derivation step and quiz answer it returns goes
 * through Math Checks before the learner sees it.
 */
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { chat, extractJson } from "./openrouter";
import { planChain } from "./models";
import { APPROACH_BRIEF, LEVEL_BRIEF } from "./presets";
import { checkClaim, checkSteps, planFunctions, summarize, type MathCheck } from "./math/checks";
import { DERIVATION_RELATIONS, parsePlan, type Plan, type RenderOptions, type Scene } from "./schema";
import { beatAt, type Branch, type ExplainMode, type Lesson, type QuizQuestion } from "./lesson";

const id = () => randomBytes(6).toString("base64url");

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

function sceneContext(plan: Plan, scene: Scene) {
  const idx = plan.scenes.findIndex((s) => s.id === scene.id);
  const before = plan.scenes[idx - 1];
  const after = plan.scenes[idx + 1];
  return [
    "LESSON: " + plan.title + (plan.insight ? " — insight: " + plan.insight : ""),
    ...(plan.notation.length ? ["NOTATION: " + plan.notation.map((n) => n.symbol + " = " + n.meaning).join("; ")] : []),
    ...(before ? ["PREVIOUS SCENE: " + before.title + " (" + before.goal + ")"] : []),
    "THIS SCENE (" + (idx + 1) + " of " + plan.scenes.length + "): " + scene.title,
    "- goal: " + scene.goal,
    ...(scene.visual ? ["- visual: " + scene.visual] : []),
    ...(scene.narration ? ["- narration: " + scene.narration] : []),
    ...(scene.equations.length ? ["- formulas shown: " + scene.equations.join("  |  ")] : []),
    ...(scene.derivation.length
      ? ["- derivation: " + scene.derivation.map((d) => d.latex + (d.why ? " (" + d.why + ")" : "")).join("  ->  ")]
      : []),
    ...(after ? ["NEXT SCENE: " + after.title] : []),
  ].join("\n");
}

// ---------------------------------------------------------------------------
// Replies
// ---------------------------------------------------------------------------

const Choice = z.object({
  text: z.coerce.string(),
  correct: z.coerce.boolean().catch(false),
  feedback: z.coerce.string().catch(""),
  misconception: z.coerce.string().catch(""),
});

const QuestionReply = z.object({
  kind: z.enum(["conceptual", "application", "misconception", "practice"]).catch("conceptual"),
  scene: z.coerce.number().int().catch(0),
  prompt: z.coerce.string(),
  choices: z.array(Choice).min(2).max(5),
  explanation: z.coerce.string().catch(""),
  claim: z.coerce.string().catch(""),
});

const Step = z.object({
  latex: z.coerce.string(),
  relation: z.enum(DERIVATION_RELATIONS).catch("equals"),
  why: z.coerce.string().catch(""),
});

const ExplainReply = z.object({
  title: z.coerce.string().catch("Another way to see it"),
  body: z.array(z.coerce.string()).catch([]),
  steps: z.array(Step).max(10).catch([]),
  check: QuestionReply.nullable().catch(null),
  scene: z.unknown().optional(),
});

const QUESTION_SHAPE = {
  kind: "conceptual | application | misconception",
  scene: "the scene number (1-based) the question is about",
  prompt: "the question; maths in $...$",
  choices: [
    { text: "an option; maths in $...$", correct: true, feedback: "why this is right", misconception: "" },
    { text: "a tempting wrong option", correct: false, feedback: "why it is wrong, kindly and specifically", misconception: "the misconception it reveals, in a few words" },
  ],
  explanation: "the reasoning behind the right answer",
  claim: "the one equation the right answer rests on, in LaTeX, e.g. \\int_0^2 x^2\\,dx = \\frac{8}{3}; '' for a purely conceptual question",
};

const WRITING = [
  "WRITING",
  "- Inline maths in $...$ (LaTeX, amsmath only). No markdown headings, no bullet lists in prose, no emoji.",
  "- Short sentences. Speak to one learner. Never restate the whole lesson.",
  "- Be correct: every number and formula is tested automatically before the learner sees it.",
].join("\n");

/** Turn a reply's question into a QuizQuestion, or null if it is malformed or its maths fails. */
function toQuestion(q: z.infer<typeof QuestionReply>, plan: Plan, fns: ReturnType<typeof planFunctions>, kind?: QuizQuestion["kind"]): QuizQuestion | null {
  const correct = q.choices.filter((c) => c.correct).length;
  if (correct !== 1 || !q.prompt.trim()) return null;
  const scene = plan.scenes[q.scene - 1] ?? null;
  let check: QuizQuestion["check"] = null;
  if (q.claim.trim()) {
    const v = checkClaim(q.claim, fns);
    // A question whose answer fails its own check is wrong: never shown.
    if (v.status === "failed") return null;
    check = v;
  }
  return {
    id: id(),
    kind: kind ?? q.kind,
    sceneId: scene?.id ?? null,
    prompt: q.prompt.trim(),
    choices: q.choices.map((c) => ({ ...c, text: c.text.trim() })),
    explanation: q.explanation.trim(),
    claim: q.claim.trim(),
    check,
  };
}

// ---------------------------------------------------------------------------
// "I'm lost here"
// ---------------------------------------------------------------------------

const MODE_BRIEF: Record<ExplainMode, string> = {
  intuitive:
    "Explain the idea behind this exact step intuitively: what is really going on, why it has to be true, in plain words and one concrete image. Little algebra. `steps` may be empty.",
  visual:
    "Describe a DIFFERENT picture of the same idea (a new diagram or motion than the scene used), and also write that picture as a storyboard `scene` the studio can render (same schema as the lesson's scenes: title, goal, visual, narration, equations, derivation, objects, frames, threeD, look). Keep the scene short (under 12 s) and 2D unless depth is essential. `body` explains what the new picture shows.",
  steps:
    "Walk through the scene's argument with NO step skipped: every algebraic move as its own step in `steps`, each with its reason in `why`. `body` frames the walk-through in one or two sentences.",
  example:
    "Show the same move on a simpler, concrete example with small numbers the learner can check by hand, then connect it back to the scene. Put the example's working in `steps`.",
};

export async function explain(args: {
  lesson: Lesson;
  sceneId: number;
  at: number | null;
  mode: ExplainMode;
  question: string;
  signal?: AbortSignal;
}): Promise<Branch> {
  const plan = args.lesson.plan!;
  const scene = plan.scenes.find((s) => s.id === args.sceneId);
  if (!scene) throw new Error("No such scene.");
  const seg = args.lesson.segments.find((s) => s.scene === "Scene" + scene.id);
  const beat = beatAt(scene, args.at, seg?.duration ?? null);
  const fns = planFunctions(plan);
  const options: RenderOptions = args.lesson.options;

  const system = [
    "You are Slate's tutor. A learner watching an animated maths lesson paused at a scene and said they are lost. Help them past exactly this point, then let them get back to the lesson.",
    "Audience: " + LEVEL_BRIEF[options.level],
    "The lesson's approach: " + APPROACH_BRIEF[options.approach].brief,
    "",
    "THIS ANSWER: " + MODE_BRIEF[args.mode],
    "",
    WRITING,
    "",
    "Return ONLY JSON: {\"title\": short heading, \"body\": [2-4 short paragraphs], \"steps\": [{\"latex\", \"relation\", \"why\"}], \"check\": one quick multiple-choice question testing the point you just explained (shape below) or null, \"scene\": a storyboard scene object or null}.",
    "steps: relation is one of " + DERIVATION_RELATIONS.join(", ") + " (the first step is 'start'; a step may begin with '=' to continue the previous one).",
    "check shape: " + JSON.stringify(QUESTION_SHAPE),
  ].join("\n");

  const user = [
    sceneContext(plan, scene),
    "",
    beat
      ? "THEY PAUSED DURING: \"" + (beat.detail || beat.action) + "\"" + (args.at != null ? " (about " + Math.round(args.at) + " s into the scene)" : "")
      : "They did not say which moment.",
    args.question.trim() ? "IN THEIR WORDS: " + args.question.trim().slice(0, 600) : "They did not say more.",
  ].join("\n");

  const ask = async (extra?: string) => {
    const res = await chat({ purpose: "tutor",
      messages: [
        { role: "system", content: system },
        { role: "user", content: extra ? user + "\n\n" + extra : user },
      ],
      models: planChain(),
      temperature: 0.4,
      maxTokens: args.mode === "visual" ? 5000 : 3000,
      reasoning: false,
      timeoutMs: 50_000,
      budgetMs: 80_000,
      signal: args.signal,
      accept: (text) => {
        try {
          const r = ExplainReply.parse(extractJson(text));
          return r.body.length || r.steps.length ? null : "empty explanation";
        } catch {
          return "reply is not the requested JSON";
        }
      },
    });
    const reply = ExplainReply.parse(extractJson(res.text));
    return { reply, checks: checkSteps(reply.steps, fns), model: res.model };
  };

  let out = await ask();
  // One bounded correction: the failing steps, with the checker's diagnostics.
  const failed = out.checks.filter((c) => c.status === "failed");
  if (failed.length) {
    try {
      const again = await ask(
        "YOUR PREVIOUS ANSWER HAD MATHEMATICAL ERRORS (found by an automatic check). Fix them:\n" +
          failed.map((c) => "- " + c.title + " [" + (c.latex ?? "") + "]: " + c.detail).join("\n"),
      );
      if (summarize(again.checks).failed < failed.length) out = again;
    } catch {
      /* keep the first answer; its failed checks are shown with it */
    }
  }

  let altScene: Scene | null = null;
  if (args.mode === "visual" && out.reply.scene && typeof out.reply.scene === "object") {
    try {
      altScene = parsePlan({ ...plan, scenes: [{ ...(out.reply.scene as object), id: 1 }] }).scenes[0];
    } catch {
      altScene = null;
    }
  }

  const checks: MathCheck[] = out.checks.map((c) => ({ ...c, sceneId: scene.id }));
  return {
    id: id(),
    sceneId: scene.id,
    at: args.at,
    mode: args.mode,
    question: args.question.trim().slice(0, 600),
    createdAt: new Date().toISOString(),
    title: out.reply.title.trim() || "Another way to see it",
    body: out.reply.body.map((p) => p.trim()).filter(Boolean).slice(0, 6),
    steps: out.reply.steps.filter((s) => s.latex.trim()),
    checks,
    check: out.reply.check ? toQuestion({ ...out.reply.check, scene: plan.scenes.indexOf(scene) + 1 }, plan, fns, "practice") : null,
    model: out.model,
    scene: altScene,
    clip: null,
  };
}

// ---------------------------------------------------------------------------
// Understanding check
// ---------------------------------------------------------------------------

export async function makeQuiz(lesson: Lesson, signal?: AbortSignal) {
  const plan = lesson.plan!;
  const fns = planFunctions(plan);
  const system = [
    "You write the short understanding check at the end of an animated maths lesson. Three multiple-choice questions, each with 4 options and exactly one correct:",
    "1. conceptual: tests the lesson's central idea, not recall of wording.",
    "2. application: uses the result on a new concrete case with numbers; its `claim` states the computation as an equation.",
    "3. misconception: built around the most common mistake on this topic; the wrong options are what students who hold it would pick.",
    "Wrong options must be plausible. Feedback on a wrong option names the reasoning error kindly and points to the idea that fixes it.",
    "Audience: " + LEVEL_BRIEF[lesson.options.level],
    "",
    WRITING,
    "",
    "Return ONLY JSON: {\"questions\": [three objects of this shape]}: " + JSON.stringify(QUESTION_SHAPE),
  ].join("\n");
  const user = [
    "LESSON: " + plan.title,
    "INSIGHT: " + (plan.insight || plan.story),
    ...plan.scenes.map(
      (s, i) => "SCENE " + (i + 1) + ": " + s.title + " — " + s.goal + (s.equations.length ? " | " + s.equations.slice(0, 4).join("  |  ") : ""),
    ),
  ].join("\n");

  const res = await chat({ purpose: "quiz",
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    models: planChain(),
    temperature: 0.5,
    maxTokens: 3500,
    reasoning: false,
    timeoutMs: 50_000,
    budgetMs: 80_000,
    signal,
    accept: (text) => {
      try {
        const qs = z.object({ questions: z.array(z.unknown()).min(1) }).parse(extractJson(text)).questions;
        return qs.some((q) => QuestionReply.safeParse(q).success) ? null : "no usable question";
      } catch {
        return "reply is not the requested JSON";
      }
    },
  });
  const raw = z.object({ questions: z.array(z.unknown()) }).parse(extractJson(res.text)).questions;
  const questions = raw
    .map((q) => QuestionReply.safeParse(q))
    .flatMap((r) => (r.success ? [r.data] : []))
    .map((q) => toQuestion(q, plan, fns))
    .filter((q): q is QuizQuestion => q !== null)
    .slice(0, 4);
  if (!questions.length) throw new Error("No question passed its own check. Try again.");
  return { questions, model: res.model, createdAt: new Date().toISOString() };
}

/** One new practice question on the scene behind a wrong answer, aimed at its misconception. */
export async function practiceQuestion(lesson: Lesson, missed: QuizQuestion, choice: number, signal?: AbortSignal) {
  const plan = lesson.plan!;
  const fns = planFunctions(plan);
  const scene = plan.scenes.find((s) => s.id === missed.sceneId) ?? plan.scenes[0];
  const picked = missed.choices[choice];
  const system = [
    "You write ONE new practice question for a learner who just answered a question wrong. Target the misconception their answer revealed, on fresh numbers or a fresh situation: not a rewording of the question they missed.",
    "4 options, exactly one correct; plausible wrong options; kind feedback on each.",
    "Audience: " + LEVEL_BRIEF[lesson.options.level],
    "",
    WRITING,
    "",
    "Return ONLY JSON of this shape: " + JSON.stringify(QUESTION_SHAPE),
  ].join("\n");
  const user = [
    sceneContext(plan, scene),
    "",
    "THEY MISSED: " + missed.prompt,
    "THEIR ANSWER: " + (picked?.text ?? "?") + (picked?.misconception ? " (misconception: " + picked.misconception + ")" : ""),
    "RIGHT ANSWER: " + (missed.choices.find((c) => c.correct)?.text ?? "?"),
  ].join("\n");

  const res = await chat({ purpose: "practice",
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    models: planChain(),
    temperature: 0.6,
    maxTokens: 1800,
    reasoning: false,
    timeoutMs: 45_000,
    budgetMs: 70_000,
    signal,
    accept: (text) => {
      try {
        QuestionReply.parse(extractJson(text));
        return null;
      } catch {
        return "reply is not a question";
      }
    },
  });
  const q = toQuestion({ ...QuestionReply.parse(extractJson(res.text)), scene: plan.scenes.indexOf(scene) + 1 }, plan, fns, "practice");
  if (!q) throw new Error("The new question failed its own check. Try again.");
  return q;
}
