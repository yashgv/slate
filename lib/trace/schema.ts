/**
 * Slate Trace: the typed contract between the diagnosis engine, the store,
 * the API and the browser. Everything the learner sees about a mistake comes
 * through these schemas, and the engine's own output is validated against
 * them before it is stored or sent.
 */
import { z } from "zod";

export const TRACE_VERSION = 1;

export const TraceInput = z.object({
  problem: z.string().trim().min(1, "Write the problem you are working on.").max(2000),
  attempt: z.string().max(4000).default(""),
  /** The step the learner finds confusing, in their words (optional). */
  confusing: z.string().max(500).default(""),
  /** What they tried to do (optional). */
  note: z.string().max(1000).default(""),
});
export type TraceInput = z.infer<typeof TraceInput>;

const Latex = z.string().max(2000);
/** Plain syntax for the browser's evaluator (lib/math/parse.ts), never code. */
const Plain = z.string().max(600);

export const STEP_VERDICTS = ["given", "correct", "incorrect", "unverified", "unreadable", "after-error"] as const;

export const TraceStep = z.object({
  index: z.number().int().min(0),
  raw: z.string(),
  latex: Latex.nullable(),
  label: z.string().nullable(),
  verdict: z.enum(STEP_VERDICTS),
  /** Why this verdict, in a sentence (may contain $...$ maths). */
  detail: z.string(),
});
export type TraceStep = z.infer<typeof TraceStep>;

/** A worked line: the maths and the reason it follows. */
export const Line = z.object({ latex: Latex, why: z.string() });
export type Line = z.infer<typeof Line>;

/**
 * Browser scenes: trusted components draw them, computing every value from
 * the expressions here with lib/math's evaluator. Versioned so a stored trace
 * keeps working after the components change.
 */
export const TraceScene = z.discriminatedUnion("kind", [
  z.object({
    v: z.literal(1),
    kind: z.literal("area-model"),
    /** (x + p)(x + q): a square or rectangle of tiles. */
    p: z.number().min(0.5).max(9),
    q: z.number().min(0.5).max(9),
    /** What the learner's answer counted: coefficients of x^2, x and 1. */
    student: z.object({ x2: z.number(), x: z.number(), c: z.number() }).nullable(),
    x: z.object({ min: z.number(), max: z.number(), value: z.number() }),
  }),
  z.object({
    v: z.literal(1),
    kind: z.literal("curve-compare"),
    variable: z.string().regex(/^[a-z]$/),
    correct: Plain,
    correctLatex: Latex,
    student: Plain.nullable(),
    studentLatex: Latex.nullable(),
    x: z.object({ min: z.number(), max: z.number(), value: z.number() }),
    /** Other variables, held at these values. */
    fixed: z.record(z.number()),
  }),
  z.object({
    v: z.literal(1),
    kind: z.literal("tangent-compare"),
    variable: z.string().regex(/^[a-z]$/),
    f: Plain,
    fLatex: Latex,
    derivative: Plain,
    derivativeLatex: Latex,
    student: Plain.nullable(),
    studentLatex: Latex.nullable(),
    /** Chain rule: the inner function u(x), its derivative, and g'(u). */
    chain: z.object({ inner: Plain, innerLatex: Latex, innerDerivative: Plain, outerAtInner: Plain, outerLatex: Latex }).nullable(),
    x: z.object({ min: z.number(), max: z.number(), value: z.number() }),
  }),
  z.object({
    v: z.literal(1),
    kind: z.literal("value-ladder"),
    variable: z.string().regex(/^[a-z]$/),
    expression: Plain,
    expressionLatex: Latex,
    steps: z.array(z.object({ plain: Plain, latex: Latex })).max(12),
    x: z.object({ min: z.number(), max: z.number(), value: z.number() }),
  }),
  z.object({
    v: z.literal(1),
    kind: z.literal("balance"),
    /** Both sides of an equation, weighed at a value of the unknown. */
    variable: z.string(),
    left: Plain,
    right: Plain,
    leftLatex: Latex,
    rightLatex: Latex,
    answer: z.number(),
    /** The value the learner's line leads to. */
    student: z.number().nullable(),
    x: z.object({ min: z.number(), max: z.number(), value: z.number() }),
  }),
  z.object({
    v: z.literal(1),
    kind: z.literal("fraction-bars"),
    op: z.enum(["+", "-", "×", "÷"]),
    a: z.object({ n: z.number().int(), d: z.number().int().min(1) }),
    b: z.object({ n: z.number().int(), d: z.number().int().min(1) }),
    answer: z.object({ n: z.number().int(), d: z.number().int().min(1) }),
    student: z.object({ n: z.number().int(), d: z.number().int().min(1) }).nullable(),
  }),
]);
export type TraceScene = z.infer<typeof TraceScene>;

export const Practice = z.object({
  /** The objective it practises, so progress can count it. */
  objective: z.string(),
  prompt: z.string(),
  /** The problem as a Trace problem statement. */
  problem: z.string(),
  latex: Latex,
  answer: Plain,
  answerLatex: Latex,
  hints: z.array(z.string()).max(3),
});
export type Practice = z.infer<typeof Practice>;

/** Bump when what the checker does (and so what a verdict means) changes. */
export const VERIFIER_VERSION = "trace-1";

/**
 * The Math Evidence Ledger: one entry per checked claim.
 *
 * status
 *   verified         the method below found agreement. With strength "exact"
 *                    (polynomial identity, exact arithmetic) that is a proof
 *                    for the stated claim; with strength "sampled" it is
 *                    agreement at `points` sample points, strong evidence but
 *                    never presented as a proof.
 *   failed           a concrete counterexample: the two sides differ at the
 *                    point recorded in `diagnostic`. One counterexample is
 *                    enough to show a claimed identity is false.
 *   unverified       the checker could not test the claim (unreadable step,
 *                    no evaluable points, an operation outside its scope).
 *   requires_review  the claim rests on a model's reading of the learner's
 *                    text that the learner has not confirmed.
 */
export const Evidence = z.object({
  step: z.number().int(),
  /** What the step is compared with. */
  from: Latex,
  /** The step, as read. */
  to: Latex.nullable(),
  /** The claim being checked, in words. */
  claim: z.string(),
  method: z.enum(["polynomial-identity", "exact-arithmetic", "numeric-sampling", "symbolic-derivative", "none"]),
  status: z.enum(["verified", "failed", "unverified", "requires_review"]),
  strength: z.enum(["exact", "sampled", "counterexample", "none"]),
  points: z.number().int().optional(),
  assumptions: z.array(z.string()),
  diagnostic: z.object({ code: z.string(), at: z.record(z.number()).optional(), have: z.number().optional(), want: z.number().optional() }).nullable(),
  verifier: z.string(),
});
export type Evidence = z.infer<typeof Evidence>;

export const DEPTHS = ["intuitive", "steps", "visual", "formal"] as const;
export type Depth = (typeof DEPTHS)[number];

export const Diagnosis = z.object({
  v: z.literal(TRACE_VERSION),
  status: z.enum(["correct", "error", "incomplete", "no-attempt", "needs-clarification", "unsupported"]),
  task: z.object({
    kind: z.enum(["expand", "factor", "simplify", "differentiate", "evaluate", "solve", "fraction"]),
    latex: Latex,
    variable: z.string(),
    at: z.record(z.number()).optional(),
    inferred: z.boolean().optional(),
  }).nullable(),
  /** The problem as the learner should read it, e.g. "Expand (x+2)^2". */
  headline: z.string(),
  steps: z.array(TraceStep),
  /** Index into steps of the earliest confirmed incorrect step. */
  firstError: z.number().int().nullable(),
  /** The correct result, verified. */
  expected: z.object({ latex: Latex, plain: Plain }).nullable(),
  /** A verified worked solution, line by line. */
  worked: z.array(Line),
  misconception: z.object({ id: z.string(), title: z.string(), summary: z.string() }).nullable(),
  /** What the diagnosis rests on: concrete, checkable facts. */
  evidence: z.array(z.string()),
  explanations: z.object({
    intuitive: z.array(z.string()),
    steps: z.array(Line),
    visual: z.string(),
    formal: z.array(z.string()),
  }),
  objective: z.object({ id: z.string(), title: z.string() }).nullable(),
  scene: TraceScene.nullable(),
  practice: Practice.nullable(),
  next: z.object({ action: z.enum(["practice", "clarify", "lesson", "fix-input"]), text: z.string() }),
  /** One focused question. Each option is either a whole new problem (`text`) or a replacement for the ambiguous fragment `from`. */
  clarification: z.object({ question: z.string(), options: z.array(z.object({ label: z.string(), text: z.string(), from: z.string().optional() })) }).nullable(),
  /** How many steps the checker verified, and how many it could not. */
  checks: z.object({ verified: z.number().int(), unverified: z.number().int() }),
  /** Every checked claim, with its method and strength. */
  ledger: z.array(Evidence).default([]),
  /** Error category of the first wrong step (lib/trace/engine.ts categorize). */
  category: z.enum(["arithmetic", "invalid-transformation", "conceptual", "notation", "incomplete", "none"]).default("none"),
  /** True when the reading of the input came from a model, not the parser (still checked here). */
  interpreted: z.boolean().default(false),
  ms: z.number().optional(),
});
export type Diagnosis = z.infer<typeof Diagnosis>;
