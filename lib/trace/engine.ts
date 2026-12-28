/**
 * Slate Trace: find the exact step where a learner's working breaks.
 *
 * Deterministic from end to end, so it runs on the server and in the browser
 * (the landing page demo runs this same code) with no model call:
 *
 *   1. read the problem: which task, which expression (lib/trace/input.ts);
 *   2. compute the verified answer (exact polynomials, symbolic derivatives);
 *   3. check every step of the working against it, in order;
 *   4. name the misconception only if the wrong step provably equals a known
 *      wrong move (lib/trace/misconceptions.ts); otherwise show the evidence
 *      (where the step and the truth disagree) without inventing a reason;
 *   5. build the explanation at four depths from the same verified pieces,
 *      a browser scene, and a different problem to try.
 *
 * Steps the checker cannot test are "unverified", never quietly passed.
 */
import { freeVars, rng } from "@/lib/math/evaluate";
import type { Node } from "@/lib/math/parse";
import {
  add, diff, equivalent, monomialNode, mul, num, polyDiff, polyEqual, polyToNode, pow, pretty, simplify, sub, sym, toLatex, toPlain, toPoly, valueAt,
  type Poly,
} from "@/lib/math/symbolic";
import { diagnoseExact, exactWrongAnswers } from "./exact";
import { Ambiguous, detectTask, readExpression, splitWorking, type Task } from "./input";
import {
  binomialPower, CATALOGUE, candidates, composition, OBJECTIVES, outerAt, pieces, product, productOfSums,
} from "./misconceptions";
import { Diagnosis, TRACE_VERSION, VERIFIER_VERSION, type Evidence, type Line, type Practice, type TraceInput, type TraceScene, type TraceStep } from "./schema";

const HEADLINE: Record<Task["kind"], string> = {
  expand: "Expand", factor: "Factor", simplify: "Simplify", differentiate: "Differentiate", evaluate: "Evaluate",
};

type Read = { raw: string; label: string | null; node: Node | null; error: string | null; ambiguous: Ambiguous | null };

/** Diagnose a learner's attempt. Pure and synchronous: safe in the browser. */
export function diagnose(input: TraceInput, opts: { seed?: number } = {}): Diagnosis {
  const started = Date.now();
  // Linear equations and fractions have a checker of their own (exact fractions, whole equations as steps).
  const exact = diagnoseExact({ problem: input.problem, attempt: input.attempt ?? "" }, opts.seed ?? hashSeed(input.problem + input.attempt));
  if (exact) return finish(exact, started);
  const raw = splitWorking(input.attempt ?? "");
  const detected = detectTask(input.problem, raw.length > 0);

  if (!detected.ok) {
    const base = empty(input.problem);
    if (detected.reason === "unsupported") {
      return finish({
        ...base, status: "unsupported",
        evidence: ["Trace checks fractions, linear equations, expansions, factoring, simplification, substitution and derivatives today. This looks like " + detected.topic + "."],
        next: { action: "lesson", text: "Build an animated lesson on it instead: Slate will storyboard it and check what it can." },
      }, started);
    }
    if (detected.reason === "ambiguous") {
      return finish({ ...base, status: "needs-clarification", clarification: { question: detected.question, options: detected.options }, next: { action: "clarify", text: detected.question } }, started);
    }
    if (detected.reason === "no-task") {
      return finish({
        ...base, status: "needs-clarification",
        clarification: {
          question: "What should I do with $" + safeLatex(detected.expression) + "$?",
          options: ["Expand", "Factor", "Differentiate", "Simplify"].map((k) => ({ label: k, text: k + " " + detected.expression })),
        },
        next: { action: "clarify", text: "Tell me what the problem asks for." },
      }, started);
    }
    return finish({ ...base, status: "needs-clarification", evidence: [detected.detail], next: { action: "fix-input", text: detected.detail } }, started);
  }

  const task = detected.task;
  let expected: Node;
  try {
    expected = answerFor(task);
  } catch (e: any) {
    return finish({
      ...empty(input.problem), status: "unsupported",
      evidence: ["I can read this, but I can't produce a checked answer for it: " + e.message + "."],
      next: { action: "lesson", text: "Build an animated lesson on it instead." },
    }, started);
  }

  // Read every step first: one unreadable or ambiguous step stops the diagnosis honestly.
  const reads: Read[] = raw.map((r) => {
    try {
      return { raw: r.text, label: r.label, node: readExpression(r.text), error: null, ambiguous: null };
    } catch (e) {
      if (e instanceof Ambiguous) return { raw: r.text, label: r.label, node: null, error: null, ambiguous: e };
      return { raw: r.text, label: r.label, node: null, error: (e as Error).message, ambiguous: null };
    }
  });

  const objective = objectiveFor(task);
  const worked = workedSolution(task, expected);
  const headline = "\\text{" + HEADLINE[task.kind] + "} \\; " + toLatex(task.expression) + (task.at ? " \\text{ at } " + Object.entries(task.at).map(([k, v]) => k + " = " + v).join(", ") : "");
  const ambiguous = reads.find((r) => r.ambiguous);
  if (ambiguous) {
    return finish({
      ...empty(input.problem), headline, task: taskOut(task), objective, worked, expected: out(expected),
      status: "needs-clarification",
      steps: reads.map((r, i) => step(i, r, r.ambiguous ? "unreadable" : "given", r.ambiguous ? "Read two ways: which did you mean?" : "")),
      clarification: { question: ambiguous.ambiguous!.question, options: ambiguous.ambiguous!.options },
      next: { action: "clarify", text: "Pick what you meant and I'll check it." },
    }, started);
  }

  // ---- check the working ---------------------------------------------------
  const steps: TraceStep[] = [];
  let firstError: number | null = null;
  let firstErrorNode: Node | null = null;
  let verified = 0;
  let unverified = 0;
  const aux: Record<string, Node> = {};
  const ledger: Evidence[] = [];
  type Entry = Omit<Evidence, "step" | "from" | "to" | "claim" | "verifier" | "assumptions"> & { assumptions?: string[] };
  const note = (i: number, r: Read, from: Node, claim: string, e: Entry) =>
    ledger.push({
      step: i, from: toLatex(from), to: r.node ? safeTo(r.node) : null, claim,
      verifier: VERIFIER_VERSION, ...e, assumptions: e.assumptions ?? [],
    });

  reads.forEach((r, i) => {
    if (!r.node) {
      steps.push(step(i, r, "unreadable", "I couldn't read this step: " + r.error + "."));
      note(i, r, task.expression, "the step follows", { method: "none", status: "unverified", strength: "none", diagnostic: { code: "unreadable" } });
      unverified++;
      return;
    }
    if (firstError !== null) {
      steps.push(step(i, r, "after-error", "Not checked against the answer: it builds on the step above."));
      return;
    }
    // Chain-rule bookkeeping: u = ..., du/dx = ..., dy/du = ...
    if (r.label && /^(u|v|w)$/i.test(r.label)) {
      aux[r.label.toLowerCase()] = r.node;
      steps.push(step(i, r, "given", "You named the inside: " + r.label + "."));
      return;
    }
    if (r.label && /^d(u|v|w)\/d[a-z]$/i.test(r.label)) {
      const name = r.label[1].toLowerCase();
      const def = aux[name];
      if (!def) {
        steps.push(step(i, r, "unverified", "I don't know what " + name + " is, so I can't check its derivative."));
        unverified++;
        return;
      }
      const truth = simplify(diff(def, task.variable));
      return judge(i, r, sameAs(r.node, truth), "the derivative of " + name, truth);
    }
    if (r.label && /^dy\/d(u|v|w)$/i.test(r.label)) {
      steps.push(step(i, r, "unverified", "The outside's derivative, in terms of " + r.label.slice(-1) + ": checked once it is put back together."));
      note(i, r, task.expression, "the outside's derivative", { method: "none", status: "unverified", strength: "none", diagnostic: { code: "intermediate-not-checked" } });
      unverified++;
      return;
    }

    if (task.kind === "differentiate") {
      // Restating the function itself is not a derivative step.
      // (Only when more working follows: a lone last line is their answer.)
      if (i < reads.length - 1 && steps.every((s) => s.verdict === "given") && equivalent(r.node, task.expression).verdict === "equal" && equivalent(r.node, expected).verdict !== "equal") {
        steps.push(step(i, r, "given", "The function itself."));
        return;
      }
      judge(i, r, sameAs(r.node, expected), "the derivative", expected, true);
    } else if (task.kind === "evaluate") {
      const want = valueAt(expected, {});
      const have = valueAt(r.node, task.at ?? {});
      const claim = "has the value of the expression at the given input";
      if (!Number.isFinite(have)) {
        steps.push(step(i, r, "unverified", "This step has no single value I can compute."));
        note(i, r, expected, claim, { method: "none", status: "unverified", strength: "none", diagnostic: { code: "no-value" } });
        unverified++;
      } else if (Math.abs(have - want) <= 1e-9 * Math.max(1, Math.abs(want))) {
        steps.push(step(i, r, "correct", "Equals $" + fmt(want) + "$, as it should."));
        note(i, r, expected, claim, { method: "exact-arithmetic", status: "verified", strength: "exact", diagnostic: null, assumptions: ["floating-point arithmetic, compared to 1 part in 10^9"] });
        verified++;
      } else {
        firstError = steps.length;
        firstErrorNode = r.node;
        steps.push(step(i, r, "incorrect", "This equals $" + fmt(have) + "$, but the expression is worth $" + fmt(want) + "$."));
        note(i, r, expected, claim, { method: "exact-arithmetic", status: "failed", strength: "counterexample", diagnostic: { code: "wrong-value", have, want } });
        verified++;
      }
    } else if (toLatex(r.node) === toLatex(task.expression)) {
      steps.push(step(i, r, "given", "The original expression."));
    } else {
      const eq = sameAs(r.node, task.expression);
      judge(i, r, eq, "the original expression", task.expression);
    }
  });

  function judge(i: number, r: Read, eq: Compared, what: string, truth: Node, derivative = false) {
    const claim = "equals " + what;
    const exact = eq.method === "polynomial-identity";
    // A derivative comes from symbolic differentiation; the step is then compared with it.
    const method = derivative && !exact ? "symbolic-derivative" : eq.method;
    const assumptions = exact ? [] : ["compared at sample points where both sides are defined; agreement there is evidence, not a proof"];
    if (eq.verdict === "equal") {
      steps.push(step(i, r, "correct", (exact ? "Equal to " : "Agrees with ") + what + (exact ? " (checked term by term)." : " at " + (eq.points ?? 0) + " sample points.")));
      note(i, r, truth, claim, { method, status: "verified", strength: exact ? "exact" : "sampled", points: eq.points, diagnostic: null, assumptions });
      verified++;
    } else if (eq.verdict === "different") {
      firstError = steps.length;
      firstErrorNode = r.node;
      const at = Object.entries(eq.at ?? {}).map(([k, v]) => k + " = " + fmt(v)).join(", ");
      steps.push(step(i, r, "incorrect", "Not equal to " + what + (at ? ": at $" + at + "$ this step gives $" + fmt(eq.a!) + "$, the right value is $" + fmt(eq.b!) + "$" : "") + "."));
      note(i, r, truth, claim, { method, status: "failed", strength: "counterexample", diagnostic: { code: "not-equal", at: eq.at, have: eq.a, want: eq.b } });
      verified++;
    } else {
      steps.push(step(i, r, "unverified", "I can't evaluate this step reliably, so it isn't checked."));
      note(i, r, truth, claim, { method: "none", status: "unverified", strength: "none", diagnostic: { code: "no-evaluable-points" } });
      unverified++;
    }
  }

  // ---- what went wrong, and why ----------------------------------------------
  const t = pieces(task, expected);
  let misconception: Diagnosis["misconception"] = null;
  const evidence: string[] = [];
  const wrong = firstErrorNode as Node | null;
  if (wrong) {
    const match = candidates(task).find((c) => sameAs(wrong, c.node).verdict === "equal");
    const entry = match ? CATALOGUE[match.id] : null;
    if (entry) {
      misconception = { id: entry.id, title: entry.title, summary: entry.summary(t) };
      evidence.push(task.kind === "evaluate"
        ? "Your step has exactly the value this move produces: $" + fmt(valueAt(match!.node, {})) + "$."
        : "Your step is exactly what this move produces: $" + toLatex(pretty(match!.node)) + "$.");
    }
    evidence.push(...differences(task, wrong, expected));
  }

  const last = [...steps].reverse().find((s) => s.verdict === "correct" || s.verdict === "incorrect");
  const lastNode = last ? reads[last.index].node : null;
  let status: Diagnosis["status"];
  if (!reads.length) status = "no-attempt";
  else if (firstError !== null) status = "error";
  // A line Slate can't read might be where the mistake is: ask, don't guess.
  else if (steps.some((s) => s.verdict === "unreadable")) status = "needs-clarification";
  else if (!last) status = "incomplete";
  else if (task.kind === "expand" && lastNode && !isExpanded(lastNode)) status = "incomplete";
  else if (task.kind === "factor" && lastNode && !isFactored(lastNode)) status = "incomplete";
  else if (task.kind === "differentiate" || task.kind === "evaluate" || equivalent(lastNode!, expected).verdict === "equal") status = "correct";
  else status = "incomplete";

  if (status === "incomplete" && last) {
    evidence.push(
      task.kind === "expand" ? "Everything you wrote is correct, but it isn't fully expanded yet."
      : task.kind === "factor" ? "Everything you wrote is correct, but it isn't written as a product yet."
      : "Everything you wrote checks out; keep going to the final answer.",
    );
  }

  const practice = makePractice(task, objective.id, opts.seed ?? hashSeed(input.problem + input.attempt));
  const explanations = explain(task, t, misconception?.id ?? null, worked, wrong);

  const d: Diagnosis = {
    v: TRACE_VERSION,
    status,
    task: taskOut(task),
    headline,
    steps,
    firstError,
    expected: out(expected),
    worked,
    misconception,
    evidence,
    explanations,
    objective,
    scene: sceneFor(task, expected, wrong ?? (status === "correct" ? null : lastNode)),
    practice,
    next: status === "correct"
      ? { action: "practice", text: "All correct. Try a different one to make sure it sticks." }
      : status === "error"
        ? { action: "practice", text: "Explore why, then try a fresh problem on your own." }
        : status === "no-attempt"
          ? { action: "practice", text: "Read the worked solution, then try one yourself." }
          : status === "needs-clarification"
            ? { action: "fix-input", text: "Rewrite the line marked “couldn't read” as one expression, like 2x cos(x^2), and check again." }
            : { action: "practice", text: "You're on the right track. Finish it, or try a fresh one." },
    clarification: null,
    checks: { verified, unverified },
    ledger,
    category: categorize(task, status, misconception?.id ?? null, wrong),
    interpreted: false,
  };
  return finish(d, started);
}

function finish(d: Diagnosis, started: number): Diagnosis {
  return Diagnosis.parse({ ...d, ms: Date.now() - started });
}

function empty(problem: string): Diagnosis {
  return {
    v: TRACE_VERSION, status: "needs-clarification", task: null, headline: "\\text{" + problem.slice(0, 120).replace(/[{}\\$]/g, "") + "}",
    steps: [], firstError: null, expected: null, worked: [], misconception: null, evidence: [],
    explanations: { intuitive: [], steps: [], visual: "", formal: [] }, objective: null, scene: null, practice: null,
    next: { action: "clarify", text: "" }, clarification: null, checks: { verified: 0, unverified: 0 }, ledger: [], category: "none", interpreted: false,
  };
}

function step(index: number, r: Read, verdict: TraceStep["verdict"], detail: string): TraceStep {
  let latex: string | null = null;
  try {
    latex = r.node ? toLatex(r.node) : null;
  } catch {
    latex = null;
  }
  return { index, raw: r.raw, latex, label: r.label, verdict, detail };
}

const out = (n: Node) => ({ latex: toLatex(n), plain: toPlain(n) });
const safeTo = (n: Node) => {
  try {
    return toLatex(n);
  } catch {
    return null;
  }
};

/**
 * The kind of mistake, from what was established (never from a model's guess):
 *   conceptual             the step equals a known wrong move (a misconception)
 *   arithmetic             a wrong value in substitution, or a polynomial off only in its constant
 *   invalid-transformation a step not equal to what it claims, with no known cause
 *   incomplete             correct so far, not finished
 */
function categorize(task: Task, status: Diagnosis["status"], misconception: string | null, wrong: Node | null): Diagnosis["category"] {
  if (status === "incomplete") return "incomplete";
  if (status !== "error" || !wrong) return "none";
  if (misconception) return "conceptual";
  if (task.kind === "evaluate") return "arithmetic";
  try {
    const d = polyDiff(toPoly(wrong), toPoly(task.kind === "differentiate" ? answerFor(task) : task.expression));
    if (d.length === 1 && d[0].key === "") return "arithmetic";
  } catch {
    /* not polynomial */
  }
  return "invalid-transformation";
}
const taskOut = (t: Task) => ({ kind: t.kind, latex: toLatex(t.expression), variable: t.variable, at: t.at, inferred: t.inferred });
const fmt = (v: number) => (Number.isInteger(Math.round(v * 1e6) / 1e6) ? String(Math.round(v)) : String(Number(v.toPrecision(4))));
const safeLatex = (s: string) => {
  try {
    return toLatex(readExpression(s));
  } catch {
    return "\\text{" + s.replace(/[{}\\$]/g, "") + "}";
  }
};

export function hashSeed(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Exact comparison for polynomials, numeric otherwise. */
type Compared = {
  verdict: "equal" | "different" | "unverified";
  method: "polynomial-identity" | "numeric-sampling";
  at?: Record<string, number>;
  a?: number;
  b?: number;
  points?: number;
};

/**
 * Exact for polynomials (coefficient by coefficient: a proof), numeric
 * sampling otherwise (agreement at many points: evidence, not a proof).
 * A difference always comes with a concrete counterexample.
 */
function sameAs(a: Node, b: Node): Compared {
  let pa: Poly | null = null;
  let pb: Poly | null = null;
  try {
    pa = toPoly(a);
    pb = toPoly(b);
  } catch {
    /* not polynomials */
  }
  if (pa && pb) {
    if (polyEqual(pa, pb)) return { verdict: "equal", method: "polynomial-identity" };
    return { ...equivalent(a, b), method: "polynomial-identity" };
  }
  return { ...equivalent(a, b), method: "numeric-sampling" };
}

// ---------------------------------------------------------------------------
// The verified answer and the worked solution
// ---------------------------------------------------------------------------

function answerFor(task: Task): Node {
  const e = task.expression;
  switch (task.kind) {
    case "expand":
      return polyToNode(toPoly(e));
    case "simplify": {
      try {
        return polyToNode(toPoly(e));
      } catch {
        return simplify(e);
      }
    }
    case "factor": {
      const f = factorQuadratic(e, task.variable);
      if (!f) throw new Error("only quadratics with rational roots can be factored here");
      return f;
    }
    case "differentiate": {
      const d = simplify(diff(e, task.variable));
      // x^3 + 2x -> 3x^2 + 2 in polynomial form; (2x+1)^5 keeps its chain-rule shape.
      if (!isExpanded(e)) return d;
      try {
        return polyToNode(toPoly(d));
      } catch {
        return d;
      }
    }
    case "evaluate": {
      const v = valueAt(e, task.at ?? {});
      if (!Number.isFinite(v)) throw new Error("the expression has no value there");
      return num(Math.round(v * 1e9) / 1e9);
    }
  }
}

/** a x^2 + b x + c with rational roots as a(x - r1)(x - r2), else null. */
function factorQuadratic(e: Node, v: string): Node | null {
  let p: Poly;
  try {
    p = toPoly(e);
  } catch {
    return null;
  }
  if ([...p.keys()].some((k) => k !== "" && k !== v && k !== v + "^2")) return null;
  const a = p.get(v + "^2") ?? 0;
  const b = p.get(v) ?? 0;
  const c = p.get("") ?? 0;
  if (!a || ![a, b, c].every(Number.isInteger)) return null;
  const disc = b * b - 4 * a * c;
  const s = Math.round(Math.sqrt(Math.max(0, disc)));
  if (disc < 0 || s * s !== disc) return null;
  // Integer-friendly form: (px + q)(rx + s) with pr = a.
  for (let pp = 1; pp <= Math.abs(a); pp++) {
    if (a % pp) continue;
    const rr = a / pp;
    for (let q = -Math.abs(c) - 1; q <= Math.abs(c) + 1; q++) {
      if (q === 0 && c !== 0) continue;
      const ss = q === 0 ? 0 : c / q;
      if (!Number.isInteger(ss)) continue;
      if (pp * ss + q * rr === b) {
        const bracket = (k: number, m: number) => {
          const lead = k === 1 ? sym(v) : mul(num(k), sym(v));
          return m === 0 ? lead : m > 0 ? add(lead, num(m)) : sub(lead, num(-m));
        };
        return mul(bracket(pp, q), bracket(rr, ss));
      }
    }
  }
  return null;
}

function workedSolution(task: Task, expected: Node): Line[] {
  const e = task.expression;
  const v = task.variable;
  const L = (n: Node | string, why: string): Line => ({ latex: typeof n === "string" ? n : toLatex(n), why });
  switch (task.kind) {
    case "expand":
    case "simplify": {
      const bp = binomialPower(e);
      if (bp && bp.n === 2) {
        const base = e.k === "bin" ? e.a : e;
        const { a, b } = bp;
        return [
          L(e, ""),
          L("= " + toLatex(mul(base, base)), "a square is the bracket times itself"),
          L("= " + [mul(a, a), mul(a, b), mul(b, a), mul(b, b)].map((x) => toLatex(pretty(x))).join(" + ").replace(/\+ -/g, "- "), "multiply every term by every term"),
          L("= " + toLatex(expected), "collect like terms: the two cross terms add up"),
        ];
      }
      const ps = productOfSums(e);
      if (ps) {
        return [
          L(e, ""),
          L("= " + [mul(ps.a, ps.c), mul(ps.a, ps.d), mul(ps.b, ps.c), mul(ps.b, ps.d)].map((x) => toLatex(pretty(x))).join(" + ").replace(/\+ -/g, "- "), "each term on the left times each term on the right"),
          L("= " + toLatex(expected), "collect like terms"),
        ];
      }
      return [L(e, ""), L("= " + toLatex(expected), task.kind === "expand" ? "multiply out and collect like terms" : "collect like terms")];
    }
    case "factor":
      return [L(e, ""), L("= " + toLatex(expected), "find two brackets whose product gives back every term"), L(toLatex(expected) + " = " + toLatex(polyToNode(toPoly(expected))), "check: expanding the brackets returns the original")];
    case "differentiate": {
      const c = composition(e, v);
      if (c) {
        const du = simplify(diff(c.inner, v));
        const u = sym("u");
        return [
          L("y = " + toLatex(e), ""),
          L("u = " + toLatex(c.inner) + ",\\quad y = " + toLatex(c.outer === "pow" ? pow(u, num(c.power!)) : { k: "fn", name: c.outer, args: [u] }), "name the inside u"),
          L("\\frac{dy}{du} = " + toLatex(simplify(outerAt(c, u))) + ",\\quad \\frac{du}{d" + v + "} = " + toLatex(du), "differentiate each part on its own"),
          L("\\frac{dy}{d" + v + "} = " + toLatex(simplify(mul(outerAt(c, c.inner), du))), "chain rule: multiply the two rates, with u put back"),
          ...(toLatex(simplify(mul(outerAt(c, c.inner), du))) !== toLatex(expected) ? [L("= " + toLatex(expected), "tidy up")] : []),
        ];
      }
      const p = product(e, v);
      if (p) {
        const df = simplify(diff(p.f, v));
        const dg = simplify(diff(p.g, v));
        return [
          L("y = " + toLatex(e), ""),
          L("f = " + toLatex(p.f) + ",\\quad g = " + toLatex(p.g), "a product of two functions"),
          L("f' = " + toLatex(df) + ",\\quad g' = " + toLatex(dg), "differentiate each factor"),
          L("\\frac{dy}{d" + v + "} = " + toLatex(simplify(add(mul(df, p.g), mul(p.f, dg)))), "product rule: f'g + fg'"),
        ];
      }
      return [L("y = " + toLatex(e), ""), L("\\frac{dy}{d" + v + "} = " + toLatex(expected), "differentiate term by term: power rule")];
    }
    case "evaluate": {
      const subbed = substitute(e, task.at ?? {});
      return [L(e, ""), L("= " + toLatex(subbed), "replace " + Object.keys(task.at ?? {}).join(", ") + " by its value, in brackets"), L("= " + toLatex(expected), "powers first, then multiplication, then addition")];
    }
  }
}

function substitute(n: Node, at: Record<string, number>): Node {
  switch (n.k) {
    case "sym": return n.name in at ? num(at[n.name]) : n;
    case "neg": return { ...n, a: substitute(n.a, at) };
    case "bin": return { ...n, a: substitute(n.a, at), b: substitute(n.b, at) };
    case "fn": return { ...n, args: n.args.map((a) => substitute(a, at)) };
    case "apply": return { ...n, arg: substitute(n.arg, at) };
    default: return n;
  }
}

// ---------------------------------------------------------------------------
// Form checks: "expanded" and "factored"
// ---------------------------------------------------------------------------

const hasSum = (n: Node): boolean => n.k === "bin" && (n.op === "+" || n.op === "-") ? true : n.k === "neg" ? hasSum(n.a) : false;

/** No bracket left to multiply out. */
export function isExpanded(n: Node): boolean {
  switch (n.k) {
    case "bin":
      if (n.op === "^") return !hasSum(n.a) && isExpanded(n.a);
      if (n.op === "*") return !(hasSum(n.a) || hasSum(n.b)) && isExpanded(n.a) && isExpanded(n.b);
      return isExpanded(n.a) && isExpanded(n.b);
    case "neg": return isExpanded(n.a);
    case "apply": return !hasSum(n.arg);
    default: return true;
  }
}

/** A product with at least one bracket in it. */
export function isFactored(n: Node): boolean {
  if (n.k === "neg") return isFactored(n.a);
  if (n.k === "apply") return hasSum(n.arg);
  if (n.k === "bin" && n.op === "*") return hasSum(n.a) || hasSum(n.b) || isFactored(n.a) || isFactored(n.b);
  if (n.k === "bin" && n.op === "^") return hasSum(n.a);
  return false;
}

// ---------------------------------------------------------------------------
// Evidence and explanations
// ---------------------------------------------------------------------------

/** Concrete differences between a wrong step and the truth. */
function differences(task: Task, wrong: Node, expected: Node): string[] {
  if (task.kind === "expand" || task.kind === "simplify" || task.kind === "factor") {
    try {
      const d = polyDiff(toPoly(wrong), toPoly(task.expression));
      return d.slice(0, 3).map(({ key, have, want }) =>
        key === ""
          ? "Your constant term is $" + fmt(have) + "$; it should be $" + fmt(want) + "$."
          : "Your $" + toLatex(monomialNode(key, 1)) + "$ term is $" + (have ? toLatex(monomialNode(key, have)) : "0") + "$; it should be $" + (want ? toLatex(monomialNode(key, want)) : "0") + "$.",
      );
    } catch {
      /* not polynomial: fall through */
    }
  }
  if (task.kind === "evaluate") {
    const at = Object.entries(task.at ?? {}).map(([k, v]) => k + " = " + fmt(v)).join(", ");
    return ["This step is worth $" + fmt(valueAt(wrong, task.at ?? {})) + "$, but at $" + at + "$ the expression is worth $" + fmt(valueAt(expected, {})) + "$."];
  }
  const eq = equivalent(wrong, expected);
  if (eq.verdict === "different" && eq.at) {
    const at = Object.entries(eq.at).map(([k, v]) => k + " = " + fmt(v)).join(", ");
    return task.kind === "differentiate"
      ? ["At $" + at + "$ your derivative gives a slope of $" + fmt(eq.a!) + "$, but the curve's actual slope there is $" + fmt(eq.b!) + "$."]
      : ["At $" + at + "$ your step is worth $" + fmt(eq.a!) + "$ but the original is worth $" + fmt(eq.b!) + "$."];
  }
  return [];
}

function explain(task: Task, t: Record<string, string>, id: string | null, worked: Line[], wrong: Node | null): Diagnosis["explanations"] {
  const entry = id ? CATALOGUE[id] : null;
  if (entry) {
    return { intuitive: entry.intuitive(t), steps: worked, visual: entry.visual(t), formal: entry.formal(t) };
  }
  // No named misconception: explain the method itself, honestly.
  const general: Record<Task["kind"], { intuitive: string[]; visual: string; formal: string[] }> = {
    expand: {
      intuitive: [`Expanding means multiplying out every bracket so that $${t.problem}$ becomes a sum of single terms.`, "Every term of one bracket meets every term of the other exactly once."],
      visual: `Drag the slider: the original and the expanded form give the same value for every input${wrong ? "; your step does not" : ""}.`,
      formal: ["Expansion uses the distributive law $a(b + c) = ab + ac$ repeatedly, then collects like terms. Two polynomials are equal exactly when every coefficient matches."],
    },
    simplify: {
      intuitive: ["Simplifying rewrites an expression in fewer pieces without changing its value for any input."],
      visual: `Drag the slider: a correct simplification gives the same value as the original everywhere${wrong ? "; the gap shows where your step changed it" : ""}.`,
      formal: ["Each step must be an identity: equal for every value of the variables, not just one."],
    },
    factor: {
      intuitive: ["Factoring runs expansion backwards: find the brackets that multiply to give the expression."],
      visual: "Drag the slider: the factored form and the original agree at every input, and the curve crosses zero exactly where a bracket is zero.",
      formal: ["For $x^2 + bx + c$, look for numbers $m, n$ with $mn = c$ and $m + n = b$; then $x^2 + bx + c = (x + m)(x + n)$. Check by expanding."],
    },
    differentiate: {
      intuitive: [`The derivative of $${t.problem}$ is its slope at each point: how fast it changes as $${t.v}$ changes.`],
      visual: `Slide $${t.v}$ along the curve: the tangent's slope is the derivative's value there${wrong ? ", and your formula's slope is drawn beside it" : ""}.`,
      formal: [`$\\dfrac{d}{d${t.v}}\\left(${t.problem}\\right) = ${t.answer}$, by the rules for sums, powers, products and compositions.`],
    },
    evaluate: {
      intuitive: ["Substitute the value in brackets, then work in order: brackets, powers, multiplication and division, addition and subtraction."],
      visual: "Move the input: every intermediate value updates in the order the expression is computed.",
      formal: ["Operator precedence is a convention: $-3^2 = -(3^2) = -9$, while $(-3)^2 = 9$. Brackets around a substituted value keep its sign attached."],
    },
  };
  const g = general[task.kind];
  return { intuitive: g.intuitive, steps: worked, visual: g.visual, formal: g.formal };
}

function objectiveFor(task: Task): { id: string; title: string } {
  const e = task.expression;
  let id = "simplify";
  if (task.kind === "expand") id = binomialPower(e) ? "expand-square" : "expand-product";
  if (task.kind === "factor") id = "factor-quadratic";
  if (task.kind === "evaluate") id = "substitution";
  if (task.kind === "differentiate") {
    id = composition(e, task.variable) ? "chain-rule" : product(e, task.variable) ? "product-rule" : e.k === "bin" && e.op === "^" ? "power-rule" : "derivative";
  }
  return { id, title: OBJECTIVES[id] };
}

// ---------------------------------------------------------------------------
// The browser scene
// ---------------------------------------------------------------------------

function sceneFor(task: Task, expected: Node, student: Node | null): TraceScene | null {
  const e = task.expression;
  const v = task.variable;
  const others = [...freeVars(e)].filter((x) => x !== v && x !== "e" && x !== "pi");
  const plain = (n: Node | null) => { try { return n ? toPlain(n) : null; } catch { return null; } };
  const latex = (n: Node | null) => { try { return n ? toLatex(n) : null; } catch { return null; } };

  if (task.kind === "expand" && v === "x" && !others.length) {
    const bp = binomialPower(e);
    const ps = productOfSums(e);
    const pq = bp && bp.n === 2 ? [bp.b, bp.b, bp.a] : ps ? [ps.b, ps.d, ps.a, ps.c] : null;
    if (pq && pq.slice(0, 2).every((n) => n.k === "num" && n.v >= 0.5 && n.v <= 9) && pq.slice(2).every((n) => n.k === "sym" && n.name === "x")) {
      let s: { x2: number; x: number; c: number } | null = null;
      try {
        const p = student ? toPoly(student) : null;
        if (p) s = { x2: p.get("x^2") ?? 0, x: p.get("x") ?? 0, c: p.get("") ?? 0 };
      } catch {
        s = null;
      }
      return { v: 1, kind: "area-model", p: (pq[0] as { v: number }).v, q: (pq[1] as { v: number }).v, student: s, x: { min: 0.5, max: 6, value: 3 } };
    }
  }
  if (task.kind === "differentiate" && !others.length) {
    const c = composition(e, v);
    const dom = domain(e, v);
    return {
      v: 1, kind: "tangent-compare", variable: v,
      f: toPlain(e), fLatex: toLatex(e), derivative: toPlain(expected), derivativeLatex: toLatex(expected),
      student: plain(student), studentLatex: latex(student),
      chain: c ? {
        inner: toPlain(c.inner), innerLatex: toLatex(c.inner), innerDerivative: toPlain(simplify(diff(c.inner, v))),
        outerAtInner: toPlain(simplify(outerAt(c, c.inner))), outerLatex: toLatex(simplify(outerAt(c, sym("u")))),
      } : null,
      x: dom,
    };
  }
  if (task.kind === "evaluate" && freeVars(e).size === 1) {
    return {
      v: 1, kind: "value-ladder", variable: v, expression: toPlain(e), expressionLatex: toLatex(e),
      steps: subexpressions(e).map((n) => ({ plain: toPlain(n), latex: toLatex(n) })),
      x: { min: -6, max: 6, value: task.at?.[v] ?? 1 },
    };
  }
  if (!others.length || others.length <= 2) {
    return {
      v: 1, kind: "curve-compare", variable: v,
      correct: toPlain(e), correctLatex: toLatex(task.kind === "factor" || task.kind === "expand" ? expected : e),
      student: plain(student), studentLatex: latex(student),
      x: domain(e, v), fixed: Object.fromEntries(others.map((o) => [o, 1])),
    };
  }
  return null;
}

/** A window where the function is defined and interesting. */
function domain(e: Node, v: string) {
  for (const [lo, hi] of [[-3, 3], [0.2, 4], [0.5, 6]] as const) {
    let ok = 0;
    for (let i = 0; i <= 40; i++) if (Number.isFinite(valueAt(e, { [v]: lo + ((hi - lo) * i) / 40 }))) ok++;
    if (ok >= 38) return { min: lo, max: hi, value: Math.round((lo + (hi - lo) * 0.65) * 10) / 10 };
  }
  return { min: 0.5, max: 4, value: 1.5 };
}

/** Compound pieces of an expression, innermost first: the order it is computed in. */
function subexpressions(n: Node, out: Node[] = []): Node[] {
  if (n.k === "bin") {
    subexpressions(n.a, out);
    subexpressions(n.b, out);
  } else if (n.k === "neg") subexpressions(n.a, out);
  else if (n.k === "fn") n.args.forEach((a) => subexpressions(a, out));
  if (n.k !== "num" && n.k !== "sym" && out.length < 8) out.push(n);
  return out;
}

// ---------------------------------------------------------------------------
// Practice: the same idea, different numbers
// ---------------------------------------------------------------------------

function makePractice(task: Task, objective: string, seed: number): Practice | null {
  const r = rng(seed);
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length) % xs.length];
  const avoid = toLatex(task.expression);
  let problem = "";
  let prompt = "";
  for (let tries = 0; tries < 6; tries++) {
    const k = pick([3, 4, 5, 6, 7]);
    const m = pick([1, 2, 3, 5]);
    switch (objective) {
      case "expand-square":
        problem = pick(["Expand (x + " + k + ")^2", "Expand (x - " + k + ")^2", "Expand (2x + " + m + ")^2"]);
        prompt = "Expand it fully, without looking back.";
        break;
      case "expand-product":
        problem = "Expand (x + " + m + ")(x + " + k + ")";
        prompt = "Multiply out both brackets.";
        break;
      case "factor-quadratic":
        problem = "Factor x^2 + " + (m + k) + "x + " + m * k;
        prompt = "Write it as two brackets.";
        break;
      case "chain-rule":
        problem = "Differentiate " + pick(["cos(" + k + "x^2)", "sin(x^3)", "(2x + 1)^" + k, "exp(x^2 + " + m + ")", "ln(x^2 + " + m + ")", "sqrt(" + k + "x + 1)"]);
        prompt = "Find the derivative. Watch the inside.";
        break;
      case "product-rule":
        problem = "Differentiate " + pick(["x^2 sin(x)", "x exp(x)", "x^3 cos(x)", "(x + " + m + ") sin(x)"]);
        prompt = "Find the derivative of the product.";
        break;
      case "power-rule":
      case "derivative":
        problem = "Differentiate " + pick([k + "x^" + (m + 1), "x^" + k + " + " + m + "x", m + "x^" + k + " - x"]);
        prompt = "Find the derivative.";
        break;
      case "substitution":
        problem = "Evaluate " + pick([m + "x^2 - " + k + "x + 1", "(x - " + m + ")^2 + " + k, "-x^2 + " + k + "x"]) + " when x = " + pick([-3, -2, 2, 4]);
        prompt = "Work out its value. Mind the signs.";
        break;
      default:
        problem = "Simplify " + m + "(x + " + k + ") - (x - " + m + ")";
        prompt = "Simplify it as far as it goes.";
    }
    const d = detectTask(problem, false);
    if (d.ok && toLatex(d.task.expression) !== avoid) {
      try {
        const answer = answerFor(d.task);
        const t = pieces(d.task, answer);
        const hintsFrom = candidates(d.task).map((c) => CATALOGUE[c.id]).find(Boolean);
        const hints = hintsFrom && hintsFrom.objective === objective ? hintsFrom.hints(t) : ["Write down what the problem asks for, then do one small step at a time.", "Check your result by putting in a number such as 2 for the variable."];
        return { objective, prompt, problem, latex: "\\text{" + HEADLINE[d.task.kind] + "} \\; " + toLatex(d.task.expression) + (d.task.at ? " \\text{ when } " + Object.entries(d.task.at).map(([a, b]) => a + " = " + b).join(", ") : ""), answer: toPlain(answer), answerLatex: toLatex(answer), hints };
      } catch {
        continue;
      }
    }
  }
  return null;
}

export type PracticeResult = {
  correct: boolean;
  /** Plain feedback with $...$ maths. */
  feedback: string;
  misconception: { id: string; title: string } | null;
  /** The answer as read, so the learner sees how it was understood. */
  readAs: string | null;
};

/** Check a practice answer. Deterministic; the same function the share page uses. */
export function checkPractice(practice: Pick<Practice, "problem" | "answer">, answer: string): PracticeResult {
  const exact = diagnoseExact({ problem: practice.problem, attempt: answer }, 1);
  if (exact) {
    const line = exact.firstError !== null ? exact.steps[exact.firstError] : exact.steps[exact.steps.length - 1];
    return {
      correct: exact.status === "correct",
      feedback: exact.status === "correct" ? "Correct: $" + (line?.latex ?? "") + "$."
        : exact.misconception?.summary ?? exact.clarification?.question ?? exact.evidence[0] ?? line?.detail ?? "Not quite yet.",
      misconception: exact.misconception ? { id: exact.misconception.id, title: exact.misconception.title } : null,
      readAs: line?.latex ?? null,
    };
  }
  const d = detectTask(practice.problem, false);
  if (!d.ok) return { correct: false, feedback: "This practice problem could not be read.", misconception: null, readAs: null };
  let node: Node;
  try {
    node = readExpression(answer.replace(/^\s*[^=]*=\s*/, (m) => (/^\s*(y|f'\s*\(x\)|dy\/dx|[a-z]'?)\s*=\s*$/i.test(m) ? "" : m)));
  } catch (e) {
    if (e instanceof Ambiguous) return { correct: false, feedback: e.question + " Add brackets so there is only one reading.", misconception: null, readAs: null };
    return { correct: false, feedback: "I couldn't read that: " + (e as Error).message + ". Try plain syntax such as 2x^2 + 3x or 2x cos(x^2).", misconception: null, readAs: null };
  }
  const task = d.task;
  const expected = answerFor(task);
  const readAs = toLatex(node);
  const eq = task.kind === "evaluate" ? (Math.abs(valueAt(node, {}) - valueAt(expected, {})) < 1e-9 ? { verdict: "equal" } : { verdict: "different" }) : sameAs(node, task.kind === "differentiate" ? expected : task.expression);
  if (eq.verdict === "equal") {
    if (task.kind === "expand" && !isExpanded(node)) return { correct: false, feedback: "That's equal, but not expanded yet: multiply out the brackets.", misconception: null, readAs };
    if (task.kind === "factor" && !isFactored(node)) return { correct: false, feedback: "That's equal, but not factored: write it as a product of brackets.", misconception: null, readAs };
    return { correct: true, feedback: "Correct: $" + readAs + "$.", misconception: null, readAs };
  }
  const match = candidates(task).find((c) => sameAs(node, c.node).verdict === "equal");
  const entry = match ? CATALOGUE[match.id] : null;
  if (entry) {
    return { correct: false, feedback: entry.summary(pieces(task, expected)), misconception: { id: entry.id, title: entry.title }, readAs };
  }
  const diffs = differences(task, node, expected);
  return { correct: false, feedback: diffs[0] ?? "Not quite: that isn't equal to the answer.", misconception: null, readAs };
}

/**
 * The mistakes Slate would recognise on this problem, each with the wrong
 * answer it leads to. Every entry was confirmed by running the checker on
 * that answer, so this never promises a diagnosis Slate would not make.
 */
export function possibleMistakes(problem: string): { id: string; title: string; answer: string }[] {
  let answers = exactWrongAnswers(problem);
  if (!answers) {
    const d = detectTask(problem, true);
    if (!d.ok) return [];
    answers = candidates(d.task).flatMap((c) => {
      try {
        return [d.task.kind === "evaluate" ? fmt(valueAt(c.node, {})) : toPlain(pretty(c.node))];
      } catch {
        return [];
      }
    });
  }
  const out = new Map<string, { id: string; title: string; answer: string }>();
  for (const answer of answers) {
    const m = diagnose({ problem, attempt: answer, confusing: "", note: "" }, { seed: 1 }).misconception;
    if (m && !out.has(m.id)) out.set(m.id, { id: m.id, title: m.title, answer });
  }
  return [...out.values()];
}

void sub;
