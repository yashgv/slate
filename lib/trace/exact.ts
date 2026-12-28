/**
 * Two tasks checked with exact fractions, start to finish:
 *
 *   solve      a linear equation in one unknown. A step is right exactly when
 *              it is an equation with the same solution as the original.
 *   fraction   one sum, difference, product or quotient of two fractions.
 *
 * As everywhere in Trace, a mistake is named only when the learner's line is
 * exactly what that wrong move produces. If two different wrong moves produce
 * the same line, nothing is named: the evidence is shown instead.
 */
import type { Node } from "@/lib/math/parse";
import { toLatex, toPlain } from "@/lib/math/symbolic";
import { freeVars } from "@/lib/math/evaluate";
import { Ambiguous, readExpression } from "./input";
import { badBrackets } from "./misconceptions";
import { makeProblem } from "./problems";
import {
  isZero, linear, linearNode, NotLinear, ONE, q, qadd, qdiv, qeq, qLatex, qmul, qneg, qPlain, qsub, toNumber, ZERO, type Linear, type Q,
} from "./rational";
import { TRACE_VERSION, VERIFIER_VERSION, type Diagnosis, type Evidence, type Line, type Practice, type TraceScene, type TraceStep } from "./schema";

type Words = { title: string; summary: string; intuitive: string[]; formal: string[]; hints: string[] };
/** What separates the two tasks; everything else about a diagnosis is shared. */
type Plan = {
  kind: "solve" | "fraction";
  variable: string;
  latex: string;
  objective: { id: string; title: string };
  expected: { latex: string; plain: string };
  worked: Line[];
  general: Omit<Words, "title" | "summary">;
  visual: string;
};

const SOLVE = { id: "linear-equation", title: "Solving linear equations" };
const FRACTIONS = { id: "fractions", title: "Working with fractions" };

const BALANCE = {
  intuitive: ["An equation is a balance: both sides weigh the same. Whatever you do to one side, do to the other, and it stays level."],
  formal: ["Adding the same number to both sides, or multiplying both by the same non-zero number, gives an equation with exactly the same solution."],
};

const EQUATION_WORDS: Record<string, Words> = {
  "moved-without-sign": {
    title: "Moved a term without changing its sign",
    summary: "A term crossed the equals sign but kept its sign. “Moving” a term really means doing the opposite to both sides, so $+$ becomes $-$ and $-$ becomes $+$.",
    ...BALANCE, hints: ["What is the opposite of the operation you want to undo?", "Do that opposite operation to both sides, and write both down."],
  },
  "one-side-only": {
    title: "Changed only one side",
    summary: "One side was changed and the other wasn't, so the two sides no longer balance.",
    ...BALANCE, hints: ["Write what you are doing next to both sides.", "Whatever you do to the left, do to the right in the same step."],
  },
  "subtracted-not-divided": {
    title: "Subtracted the number in front instead of dividing",
    summary: "The number in front multiplies the unknown. Division undoes multiplication; subtraction doesn't.",
    intuitive: ["$3x$ means three lots of $x$. To find one lot, share equally: divide by $3$.", "Subtracting $3$ would only undo $x + 3$."],
    formal: ["If $ax = b$ with $a \\ne 0$, multiplying both sides by $\\frac{1}{a}$ gives $x = \\frac{b}{a}$."],
    hints: ["What does the number next to the letter do to it: add, or multiply?", "What undoes multiplying?"],
  },
  "wrong-inverse": {
    title: "Repeated the operation instead of undoing it",
    summary: "To undo multiplying, divide; to undo dividing, multiply. Here the same operation was done again.",
    intuitive: ["Undoing means going backwards. If $x$ was multiplied by $2$, dividing by $2$ takes you back."],
    formal: ["If $ax = b$ with $a \\ne 0$, then $x = \\frac{b}{a}$, not $ab$."],
    hints: ["What was done to the unknown?", "Do the opposite of it to both sides."],
  },
  "division-flipped": {
    title: "Divided the wrong way round",
    summary: "The numbers were divided in the wrong order. The number in front of the unknown goes underneath.",
    intuitive: ["If $4$ bags weigh $12$, one bag weighs $12 \\div 4$, not $4 \\div 12$."],
    formal: ["If $ax = b$ with $a \\ne 0$, then $x = \\frac{b}{a}$, not $\\frac{a}{b}$."],
    hints: ["Which number is multiplying the unknown? Divide by that one.", "Put your answer back into the equation. Does it work?"],
  },
  "lost-negative": {
    title: "Lost a negative sign",
    summary: "The size is right but the sign isn't. Check the signs when you divide.",
    intuitive: ["A negative divided by a positive is negative, and a negative divided by a negative is positive."],
    formal: ["$\\frac{-b}{a} = \\frac{b}{-a} = -\\frac{b}{a}$, while $\\frac{-b}{-a} = \\frac{b}{a}$."],
    hints: ["Look at the sign in front of the unknown.", "Put your answer back into the equation. Does it work?"],
  },
  "distributed-first-only": {
    title: "Multiplied only the first term in the bracket",
    summary: "The number outside multiplies everything inside the bracket, not just the first term.",
    intuitive: ["$2(x + 3)$ is two lots of $x + 3$: that's two $x$'s and two $3$'s."],
    formal: ["Distributive law: $a(b + c) = ab + ac$."],
    hints: ["How many terms are inside the bracket?", "Multiply each of them by the number outside."],
  },
  "distributed-sign": {
    title: "Missed a sign change when opening the bracket",
    summary: "A negative outside the bracket changes the sign of every term inside, including the second one.",
    intuitive: ["Taking away a whole bracket takes away each part of it. Taking away a $-3$ adds $3$."],
    formal: ["$-a(b - c) = -ab + ac$: a negative times a negative is positive."],
    hints: ["What is the sign of the number outside the bracket?", "Multiply it by each term in turn, sign included."],
  },
};

const FRACTION_WORDS: Record<string, Words> = {
  "tops-and-bottoms": {
    title: "Worked across the tops and the bottoms",
    summary: "The tops and the bottoms were combined separately. The bottom says what size the pieces are, so it isn't added or subtracted: first cut both into pieces of the same size.",
    intuitive: ["Half a pizza and a third of a pizza is more than half. Adding across gives $\\frac{2}{5}$, which is less than the half you started with."],
    formal: ["$\\frac{a}{b} \\pm \\frac{c}{d} = \\frac{ad \\pm bc}{bd}$."],
    hints: ["Are the pieces the same size yet?", "Find a number both bottoms divide into, and rewrite each fraction with it."],
  },
  "bottoms-only": {
    title: "Changed the bottoms but not the tops",
    summary: "The bottoms became the same but the tops stayed as they were, which changes what each fraction is worth.",
    intuitive: ["Cutting each piece in two gives twice as many pieces. If the bottom doubles, the top must double too."],
    formal: ["$\\frac{a}{b} = \\frac{ka}{kb}$: top and bottom are multiplied by the same number."],
    hints: ["What did you multiply each bottom by?", "Multiply that fraction's top by the same number."],
  },
  "cross-multiplied": {
    title: "Turned one fraction over when multiplying",
    summary: "One fraction was turned upside down. That's for dividing. To multiply, go straight across: top times top, bottom times bottom.",
    intuitive: ["Half of a third is a sixth: smaller than either. Multiplying by a fraction less than one makes things smaller."],
    formal: ["$\\frac{a}{b} \\times \\frac{c}{d} = \\frac{ac}{bd}$."],
    hints: ["Multiply the two tops.", "Then multiply the two bottoms."],
  },
  "not-flipped": {
    title: "Divided without turning the second fraction over",
    summary: "The fractions were multiplied as they were. Dividing by a fraction means multiplying by it turned upside down.",
    intuitive: ["How many quarters fit in a half? Two, so $\\frac{1}{2} \\div \\frac{1}{4} = 2$. The answer grew, because the pieces are small."],
    formal: ["$\\frac{a}{b} \\div \\frac{c}{d} = \\frac{a}{b} \\times \\frac{d}{c}$."],
    hints: ["Which fraction are you dividing by?", "Turn that one over, then multiply."],
  },
  "flipped-first": {
    title: "Turned over the wrong fraction",
    summary: "The first fraction was turned over. It is the second one, the one you divide by, that flips.",
    intuitive: ["The first fraction is how much you have, so it stays as it is. The second is the size of piece you're counting."],
    formal: ["$\\frac{a}{b} \\div \\frac{c}{d} = \\frac{a}{b} \\times \\frac{d}{c}$, not $\\frac{b}{a} \\times \\frac{c}{d}$."],
    hints: ["Keep the first fraction as it is.", "Turn over the second one, then multiply."],
  },
};

/** The one id every match shares, or null when different mistakes fit equally well. */
function only(ids: string[]): string | null {
  return new Set(ids).size === 1 ? ids[0] : null;
}

/** readExpression, with 1/2 ÷ 3/4 read as one fraction divided by another. */
export const read = (s: string) => readExpression(s.replace(/(\d+\s*\/\s*\d+|\d+)\s*÷\s*(\d+\s*\/\s*\d+|\d+)/g, "($1)/($2)"));

const text = (s: string) => "\\text{" + s.replace(/[{}\\$]/g, "") + "}";
const tidy = (t: string) => t.replace(/\s+/g, "");

function base(p: Plan, status: Diagnosis["status"]): Diagnosis {
  return {
    v: TRACE_VERSION, status,
    task: { kind: p.kind, latex: p.latex, variable: p.variable },
    headline: "\\text{" + (p.kind === "solve" ? "Solve" : "Work out") + "} \\; " + p.latex,
    steps: [], firstError: null, expected: p.expected, worked: p.worked, misconception: null, evidence: [],
    explanations: { intuitive: p.general.intuitive, steps: p.worked, visual: p.visual, formal: p.general.formal },
    objective: p.objective, scene: null, practice: null, next: { action: "practice", text: "" }, clarification: null,
    checks: { verified: 0, unverified: 0 }, ledger: [], category: "none", interpreted: false,
  };
}

function blank(problem: string, status: Diagnosis["status"], action: Diagnosis["next"]["action"], detail: string): Diagnosis {
  return {
    v: TRACE_VERSION, status, task: null, headline: text(problem.slice(0, 120)), steps: [], firstError: null, expected: null, worked: [],
    misconception: null, evidence: detail ? [detail] : [], explanations: { intuitive: [], steps: [], visual: "", formal: [] }, objective: null, scene: null,
    practice: null, next: { action, text: detail }, clarification: null, checks: { verified: 0, unverified: 0 }, ledger: [], category: "none", interpreted: false,
  };
}

const unclear = (d: Diagnosis, e: Ambiguous): Diagnosis => ({
  ...d, status: "needs-clarification", clarification: { question: e.question, options: e.options }, next: { action: "clarify", text: e.question },
});

/** One line of working, already judged. */
type Judged = { raw: string; latex: string | null; verdict: TraceStep["verdict"]; detail: string; final?: boolean; mistake?: Words & { id: string } | null; evidence?: string[]; scene?: TraceScene | null };

function assemble(p: Plan, lines: Judged[], calm: TraceScene | null, practice: Practice | null): Diagnosis {
  const firstError = lines.findIndex((l) => l.verdict === "incorrect");
  const wrong = firstError >= 0 ? lines[firstError] : null;
  const judged = lines.filter((l) => l.verdict === "correct" || l.verdict === "incorrect");
  const last = judged[judged.length - 1];
  let status: Diagnosis["status"];
  if (!lines.length) status = "no-attempt";
  else if (wrong) status = "error";
  else if (lines.some((l) => l.verdict === "unreadable")) status = "needs-clarification";
  else status = last?.final ? "correct" : "incomplete";
  const d = base(p, status);
  d.steps = lines.map((l, i) => ({ index: i, raw: l.raw, latex: l.latex, label: null, verdict: wrong && i > firstError ? "after-error" : l.verdict, detail: wrong && i > firstError ? "Not checked against the answer: it builds on the step above." : l.detail }));
  d.firstError = wrong ? firstError : null;
  d.checks = { verified: d.steps.filter((s) => s.verdict === "correct" || s.verdict === "incorrect").length, unverified: d.steps.filter((s) => s.verdict === "unreadable" || s.verdict === "unverified").length };
  d.ledger = d.steps.filter((s) => s.verdict !== "given" && s.verdict !== "after-error").map((s): Evidence => {
    const checked = s.verdict === "correct" || s.verdict === "incorrect";
    return {
      step: s.index, from: p.latex, to: s.latex, claim: p.kind === "solve" ? "has the same solution as the equation" : "has the value of the calculation",
      method: checked ? "exact-arithmetic" : "none", status: s.verdict === "correct" ? "verified" : checked ? "failed" : "unverified",
      strength: s.verdict === "correct" ? "exact" : checked ? "counterexample" : "none", assumptions: [],
      diagnostic: s.verdict === "correct" ? null : { code: checked ? "not-equal" : "unreadable" }, verifier: VERIFIER_VERSION,
    };
  });
  const m = wrong?.mistake;
  if (m) {
    d.misconception = { id: m.id, title: m.title, summary: m.summary };
    d.explanations = { ...d.explanations, intuitive: m.intuitive, formal: m.formal };
  }
  d.evidence = wrong?.evidence ?? (status === "incomplete" ? ["Everything you wrote is correct so far. " + (p.kind === "solve" ? "Keep going until you have $" + p.variable + " = \\ldots$" : "Keep going to a single fraction in its lowest terms.")] : []);
  d.category = m ? "conceptual" : wrong ? "arithmetic" : status === "incomplete" ? "incomplete" : "none";
  d.scene = wrong?.scene ?? calm;
  d.practice = practice;
  d.next = status === "needs-clarification"
    ? { action: "fix-input", text: p.kind === "solve" ? "Rewrite the line marked “couldn't read” as an equation, like 2x = 8, and check again." : "Rewrite the line marked “couldn't read” with numbers and fractions, like 3/6 + 2/6, and check again." }
    : { action: "practice", text: { correct: "All correct. Try a different one to make sure it sticks.", error: "See why, then try a fresh problem on your own.", "no-attempt": "Read the worked solution, then try one yourself.", incomplete: "You're on the right track. Finish it, or try a fresh one.", unsupported: "" }[status] };
  return d;
}

// ---------------------------------------------------------------------------
// Linear equations
// ---------------------------------------------------------------------------

type Eq = { l: Linear; r: Linear };
type Equation = { v: string; left: Node; right: Node; eq: Eq; root: Q };

const rootOf = (e: Eq): Q | null => {
  const a = qsub(e.l.a, e.r.a);
  return isZero(a) ? null : qdiv(qsub(e.r.b, e.l.b), a);
};
const L = (a: Q, b: Q): Linear => ({ a, b });
const eqLatex = (a: Node, b: Node) => toLatex(a) + " = " + toLatex(b);

/** "Solve 2x + 3 = 11": the equation, or why not. Null when the problem asks for something else. */
function readEquation(problem: string): Equation | { stop: Diagnosis } | null {
  const m = problem.trim().match(/^(?:please\s+)?(?:solve|find\s+(?:the\s+value\s+of\s+)?[a-z]\s+(?:if|when|in)|make\s+[a-z]\s+the\s+subject\s+of)\b(?:\s+(?:the\s+)?equation)?(?:\s+for\s+[a-z])?\s*:?\s*(.+?)(?:\s+for\s+[a-z])?[\s.]*$/i);
  if (!m) return null;
  const sides = m[1].split("=");
  if (sides.length !== 2) return null;
  let left: Node, right: Node;
  try {
    [left, right] = [read(sides[0]), read(sides[1])];
  } catch (e) {
    if (e instanceof Ambiguous) return { stop: unclear(blank(problem, "needs-clarification", "clarify", ""), e) };
    return null;
  }
  const vars = [...new Set([...freeVars(left), ...freeVars(right)])].filter((x) => x !== "e" && x !== "pi");
  if (vars.length !== 1) return null;
  const v = vars[0];
  try {
    const eq = { l: linear(left, v), r: linear(right, v) };
    const root = rootOf(eq);
    if (!root) return { stop: blank(problem, "unsupported", "fix-input", "This equation doesn't have exactly one solution, so there is no single answer to check against.") };
    return { v, left, right, eq, root };
  } catch (e) {
    if (e instanceof NotLinear) return null;
    throw e;
  }
}

/** The equations each known wrong move turns `from` into. */
function wrongMoves(from: { left: Node; right: Node; eq: Eq }, v: string): { id: string; eq: Eq }[] {
  const { l: { a, b }, r: { a: c, b: d } } = from.eq;
  const out: { id: string; eq: Eq }[] = [];
  const push = (id: string, l: Linear, r: Linear) => out.push({ id, eq: { l, r } });
  const O = ZERO;
  if (!isZero(b)) {
    push("moved-without-sign", L(a, O), L(c, qadd(d, b)));
    push("one-side-only", L(a, O), L(c, d));
  }
  if (!isZero(c)) {
    push("moved-without-sign", L(qadd(a, c), b), L(O, d));
    push("moved-without-sign", L(O, b), L(qadd(a, c), d));
    push("moved-without-sign", L(qadd(a, c), O), L(O, qsub(d, b)));
    push("one-side-only", L(a, b), L(O, d));
    push("one-side-only", L(a, O), L(O, qsub(d, b)));
    if (!isZero(d)) push("moved-without-sign", L(a, qadd(b, d)), L(c, O));
    if (!isZero(b)) {
      push("moved-without-sign", L(qsub(a, c), O), L(O, qadd(d, b)));
      push("moved-without-sign", L(qadd(a, c), O), L(O, qadd(d, b)));
      push("one-side-only", L(qsub(a, c), O), L(O, d));
    }
  }
  const A = qsub(a, c);
  const D = qsub(d, b);
  const x = L(ONE, O);
  if (!isZero(A) && !isZero(D) && !qeq(A, ONE)) {
    if (!qeq(A, q(-1))) {
      push("one-side-only", x, L(O, D));
      if (A.d === 1 && A.n > 1) push("subtracted-not-divided", x, L(O, qsub(D, A)));
      push("wrong-inverse", x, L(O, qmul(D, A)));
      push("division-flipped", x, L(O, qdiv(A, D)));
    }
    if (A.n < 0 || D.n < 0) push("lost-negative", x, L(O, qneg(qdiv(D, A))));
  }
  for (const [side, node] of [["l", from.left], ["r", from.right]] as const) {
    for (const bad of badBrackets(node)) {
      try {
        out.push({ id: bad.id, eq: { ...from.eq, [side]: linear(bad.node, v) } });
      } catch {
        /* overflow: not a candidate */
      }
    }
  }
  return out;
}

const sameSides = (x: Eq, y: Eq) => {
  const same = (p: Linear, r: Linear) => qeq(p.a, r.a) && qeq(p.b, r.b);
  return (same(x.l, y.l) && same(x.r, y.r)) || (same(x.l, y.r) && same(x.r, y.l));
};

/** Name a wrong line only if exactly one kind of mistake leads to it. */
function nameMove(from: { left: Node; right: Node; eq: Eq }, wrong: Eq, right: Q, v: string): string | null {
  const moves = wrongMoves(from, v).filter((m) => {
    const r = rootOf(m.eq);
    return r && !qeq(r, right);
  });
  const written = moves.filter((m) => sameSides(m.eq, wrong));
  if (written.length) return only(written.map((m) => m.id));
  const root = rootOf(wrong);
  return root ? only(moves.filter((m) => qeq(rootOf(m.eq)!, root)).map((m) => m.id)) : null;
}

function solveSteps(e: Equation): Line[] {
  const { l, r } = e.eq;
  const v = e.v;
  const out: Line[] = [{ latex: eqLatex(e.left, e.right), why: "" }];
  const put = (a: Linear, b: Linear, why: string) => {
    const latex = eqLatex(linearNode(a, v), linearNode(b, v));
    if (latex !== out[out.length - 1].latex) out.push({ latex, why });
  };
  put(l, r, "open any brackets and collect like terms");
  // Collect the unknown on the side where it is bigger, so its number stays positive when it can.
  const keepLeft = isZero(r.a) || (!isZero(l.a) && toNumber(l.a) >= toNumber(r.a));
  const [a, b] = keepLeft ? [l, r] : [r, l];
  const A = qsub(a.a, b.a);
  const show = (x: Linear, y: Linear, why: string) => (keepLeft ? put(x, y, why) : put(y, x, why));
  if (!isZero(b.a)) show(L(A, a.b), L(ZERO, b.b), (b.a.n > 0 ? "subtract $" : "add $") + toLatex(linearNode(L(q(Math.abs(b.a.n), b.a.d), ZERO), v)) + "$ " + (b.a.n > 0 ? "from" : "to") + " both sides");
  if (!isZero(a.b)) show(L(A, ZERO), L(ZERO, qsub(b.b, a.b)), (a.b.n > 0 ? "subtract $" : "add $") + qLatex(q(Math.abs(a.b.n), a.b.d)) + "$ " + (a.b.n > 0 ? "from" : "to") + " both sides");
  if (!qeq(A, ONE)) put(L(ONE, ZERO), L(ZERO, e.root), A.d === 1 ? "divide both sides by $" + A.n + "$" : "multiply both sides by $" + qLatex(qdiv(ONE, A)) + "$");
  else put(L(ONE, ZERO), L(ZERO, e.root), "the unknown on its own");
  return out;
}

function balance(e: Equation, student: Q | null): TraceScene {
  const r = toNumber(e.root);
  const s = student ? toNumber(student) : r;
  const far = Math.abs(s - r) > 40;
  const pad = Math.max(3, Math.abs(far ? 0 : s - r) * 0.4);
  return {
    v: 1, kind: "balance", variable: e.v, left: toPlain(e.left), right: toPlain(e.right), leftLatex: toLatex(e.left), rightLatex: toLatex(e.right),
    answer: r, student: student && !far ? s : null,
    x: { min: Math.floor(Math.min(r, far ? r : s) - pad), max: Math.ceil(Math.max(r, far ? r : s) + pad), value: student && !far ? s : Math.floor(r) - 1 },
  };
}

const eqPlan = (e: Equation): Plan => ({
  kind: "solve", variable: e.v, latex: eqLatex(e.left, e.right), objective: SOLVE,
  expected: { latex: e.v + " = " + qLatex(e.root), plain: qPlain(e.root) }, worked: solveSteps(e),
  general: { ...BALANCE, hints: ["Undo what was done to the unknown, one step at a time.", "Put your answer back in: do both sides come out the same?"] },
  visual: `Slide $${e.v}$: the scale is level only when both sides are worth the same.`,
});

const LONE_NUMBER = /^\s*[-−]?\s*\d+(\.\d+)?(\s*\/\s*\d+)?\s*$/;
/** x = 4, 4 = x, x = -7/3, x = 0.5: solved, with nothing left to work out. */
const solved = (a: string, b: string, v: string) => (a.trim() === v && LONE_NUMBER.test(b)) || (b.trim() === v && LONE_NUMBER.test(a));

function judgeEquation(e: Equation, attempt: string): Judged[] | Ambiguous {
  const out: Judged[] = [];
  let prev: { left: Node; right: Node; eq: Eq } = e;
  const rows: string[][] = [];
  const texts = attempt.split(/\r?\n/).map((s) => s.replace(/^\s*(=>|⇒|→|∴|so|therefore|then|answer:?|ans:?)\s*/i, "").trim()).filter(Boolean);
  texts.forEach((line, i) => {
    const parts = line.split("=").map((s) => s.trim());
    if (parts.length === 1 && i === texts.length - 1 && LONE_NUMBER.test(line)) rows.push([e.v, line]);
    else if (parts.length > 2 && parts.every(Boolean)) for (let k = 1; k < parts.length; k++) rows.push([parts[0], parts[k]]);
    else rows.push(parts);
  });
  for (const parts of rows) {
    const raw = parts.join(" = ");
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      out.push({ raw, latex: null, verdict: "unreadable", detail: "Each line should be an equation, with something on both sides of one equals sign." });
      continue;
    }
    let left: Node, right: Node, eq: Eq;
    try {
      [left, right] = [read(parts[0]), read(parts[1])];
      eq = { l: linear(left, e.v), r: linear(right, e.v) };
    } catch (err) {
      if (err instanceof Ambiguous) return err;
      out.push({ raw, latex: null, verdict: "unreadable", detail: "I couldn't read this line: " + (err as Error).message + "." });
      continue;
    }
    const latex = eqLatex(left, right);
    if (isZero(eq.l.a) && isZero(eq.r.a) && qeq(eq.l.b, eq.r.b)) {
      out.push({ raw, latex, verdict: "given", detail: "Both sides are equal: a check." });
      continue;
    }
    const root = rootOf(eq);
    if (root && qeq(root, e.root)) {
      const restated = !out.length && sameSides(eq, e.eq) && latex === eqLatex(e.left, e.right);
      out.push(restated
        ? { raw, latex, verdict: "given", detail: "The original equation." }
        : { raw, latex, verdict: "correct", detail: "Has the same solution as the original equation.", final: solved(parts[0], parts[1], e.v) });
      prev = { left, right, eq };
      continue;
    }
    const id = nameMove(prev, eq, e.root, e.v) ?? nameMove(e, eq, e.root, e.v);
    const evidence: string[] = [];
    if (root) {
      const at = (x: Linear) => qadd(qmul(x.a, root), x.b);
      const [lv, rv] = [at(e.eq.l), at(e.eq.r)];
      evidence.push(`This line gives $${e.v} = ${qLatex(root)}$. Put that into the original: the left side is $${qLatex(lv)}$ but the right side is $${qLatex(rv)}$.`);
    } else evidence.push("This line can't be true for the solution of the original equation.");
    out.push({
      raw, latex, verdict: "incorrect", detail: "This equation has a different solution from the original.", evidence,
      mistake: id ? { id, ...EQUATION_WORDS[id] } : null, scene: balance(e, root),
    });
    break;
  }
  // Lines after the first wrong one are listed, not judged.
  for (const parts of rows.slice(out.length)) out.push({ raw: parts.join(" = "), latex: null, verdict: "after-error", detail: "" });
  return out;
}

// ---------------------------------------------------------------------------
// Fractions
// ---------------------------------------------------------------------------

type Op = "+" | "-" | "×" | "÷";
type Frac = { n: number; d: number };
type Calculation = { a: Frac; b: Frac; op: Op; value: Q; latex: string };

const SIDE = "(-?\\d{1,4})(?:\\s*\\/\\s*(\\d{1,4}))?";
const CALC = new RegExp("^(?:(?:please|work out|calculate|compute|simplify|evaluate|add|subtract|multiply|divide|what is|find)\\b[\\s:]*)*" + SIDE + "\\s*([+\\-−*×·÷])\\s*" + SIDE + "\\s*(?:=\\s*)?[?.]?$", "i");
const OPS: Record<string, Op> = { "+": "+", "-": "-", "−": "-", "*": "×", "×": "×", "·": "×", "÷": "÷" };

function readCalculation(problem: string): Calculation | null {
  const m = problem.trim().match(CALC);
  // At least one real fraction: 3 + 4 is not a fractions problem.
  if (!m || (!m[2] && !m[5])) return null;
  const a = { n: Number(m[1]), d: Number(m[2] ?? 1) };
  const b = { n: Number(m[4]), d: Number(m[5] ?? 1) };
  const op = OPS[m[3]];
  if (!a.d || !b.d || (op === "÷" && !b.n)) return null;
  const [x, y] = [q(a.n, a.d), q(b.n, b.d)];
  const value = op === "+" ? qadd(x, y) : op === "-" ? qsub(x, y) : op === "×" ? qmul(x, y) : qdiv(x, y);
  return { a, b, op, value, latex: fLatex(a) + " " + { "+": "+", "-": "-", "×": "\\times", "÷": "\\div" }[op] + " " + fLatex(b) };
}

const fLatex = (f: Frac) => (f.d === 1 ? String(f.n) : (f.n < 0 ? "-" : "") + "\\frac{" + Math.abs(f.n) + "}{" + f.d + "}");
/** q(a, b) divides out the common factor, so a / q(a, b).n is that factor. */
const lcm = (a: number, b: number) => (a * b) / (a / q(a, b).n);

function wrongFractions(c: Calculation): { id: string; value: Q }[] {
  const { a, b, op } = c;
  const out: { id: string; value: Q }[] = [];
  const push = (id: string, n: number, d: number) => {
    if (d) out.push({ id, value: q(n, d) });
  };
  if (op === "+" || op === "-") {
    const s = op === "+" ? 1 : -1;
    if (a.d !== b.d) {
      push("tops-and-bottoms", a.n + s * b.n, op === "+" ? a.d + b.d : Math.abs(a.d - b.d));
      push("bottoms-only", a.n + s * b.n, a.d * b.d);
      push("bottoms-only", a.n + s * b.n, lcm(a.d, b.d));
    } else if (op === "+") push("tops-and-bottoms", a.n + b.n, a.d + b.d);
  }
  if (op === "×") {
    push("cross-multiplied", a.n * b.d, a.d * b.n);
    push("cross-multiplied", a.d * b.n, a.n * b.d);
  }
  if (op === "÷") {
    push("not-flipped", a.n * b.n, a.d * b.d);
    push("flipped-first", a.d * b.n, a.n * b.d);
  }
  return out.filter((w) => !qeq(w.value, c.value));
}

function fractionSteps(c: Calculation): Line[] {
  const { a, b, op } = c;
  const out: Line[] = [{ latex: c.latex, why: "" }];
  const put = (latex: string, why: string) => {
    if (latex !== out[out.length - 1].latex.replace(/^= /, "")) out.push({ latex: "= " + latex, why });
  };
  let n: number, d: number;
  if (op === "+" || op === "-") {
    d = lcm(a.d, b.d);
    const [x, y] = [a.n * (d / a.d), b.n * (d / b.d)];
    if (a.d !== b.d) put(fLatex({ n: x, d }) + " " + op + " " + fLatex({ n: y, d }), "rewrite both with the same bottom, " + d);
    n = op === "+" ? x + y : x - y;
    put(fLatex({ n, d }), (op === "+" ? "add" : "subtract") + " the tops; the bottom stays the same");
  } else {
    const [x, y] = op === "÷" ? [b.d, b.n] : [b.n, b.d];
    if (op === "÷") put(fLatex(a) + " \\times " + fLatex({ n: x, d: y }), "dividing by a fraction is multiplying by it turned over");
    [n, d] = [a.n * x, a.d * y];
    put(fLatex({ n, d }), "top times top, bottom times bottom");
  }
  put(qLatex(c.value), "divide top and bottom by the same number to reach lowest terms");
  return out;
}

const bars = (c: Calculation, student: Q | null): TraceScene => ({
  v: 1, kind: "fraction-bars", op: c.op, a: c.a, b: c.b, answer: c.value, student: student && Math.abs(toNumber(student)) <= 12 ? student : null,
});

const fractionPlan = (c: Calculation): Plan => ({
  kind: "fraction", variable: "x", latex: c.latex, objective: FRACTIONS, expected: { latex: qLatex(c.value), plain: qPlain(c.value) }, worked: fractionSteps(c),
  general: {
    intuitive: ["The bottom of a fraction says how big the pieces are. The top says how many you have."],
    formal: [{ "+": "$\\frac{a}{b} + \\frac{c}{d} = \\frac{ad + bc}{bd}$", "-": "$\\frac{a}{b} - \\frac{c}{d} = \\frac{ad - bc}{bd}$", "×": "$\\frac{a}{b} \\times \\frac{c}{d} = \\frac{ac}{bd}$", "÷": "$\\frac{a}{b} \\div \\frac{c}{d} = \\frac{ad}{bc}$" }[c.op] + "."],
    hints: c.op === "+" || c.op === "-" ? ["Are the pieces the same size yet?", "Rewrite both fractions with the same bottom."] : c.op === "×" ? ["Multiply the tops.", "Then multiply the bottoms."] : ["Turn over the fraction you are dividing by.", "Then multiply."],
  },
  visual: "Every bar uses the same scale, so you can compare the lengths directly.",
});

function judgeFraction(c: Calculation, attempt: string): Judged[] | Ambiguous {
  const out: Judged[] = [];
  const parts = attempt.split(/\r?\n|=/).map((s) => s.replace(/^\s*(so|then|answer:?|ans:?)\s*/i, "").trim()).filter(Boolean);
  for (const raw of parts) {
    let value: Q;
    let latex: string;
    try {
      const node = read(raw);
      const l = linear(node, "");
      value = l.b;
      latex = toLatex(node);
    } catch (e) {
      if (e instanceof Ambiguous) return e;
      out.push({ raw, latex: null, verdict: "unreadable", detail: "I couldn't read this step as a calculation with numbers: " + (e as Error).message + "." });
      continue;
    }
    if (!out.length && tidy(raw).replace(/[*·]/g, "×") === tidy(plainCalc(c))) {
      out.push({ raw, latex: c.latex, verdict: "given", detail: "The original calculation." });
      continue;
    }
    if (qeq(value, c.value)) {
      const f = raw.replace(/−/g, "-").match(/^(-?\d+)(?:\s*\/\s*(\d+))?$/);
      const lowest = f ? Number(f[2] ?? 1) === value.d : /^-?\d*\.\d+$/.test(raw);
      out.push({ raw, latex, verdict: "correct", detail: "Equals $" + qLatex(c.value) + "$, exactly.", final: lowest });
      continue;
    }
    const id = only(wrongFractions(c).filter((w) => qeq(w.value, value)).map((w) => w.id));
    out.push({
      raw, latex, verdict: "incorrect", detail: "This is worth $" + qLatex(value) + "$, but the calculation is worth $" + qLatex(c.value) + "$.",
      evidence: ["Your step is about $" + near(value) + "$; the calculation is about $" + near(c.value) + "$."],
      mistake: id ? { id, ...FRACTION_WORDS[id] } : null, scene: bars(c, value),
    });
    break;
  }
  for (const raw of parts.slice(out.length)) out.push({ raw, latex: null, verdict: "after-error", detail: "" });
  return out;
}

const near = (x: Q) => String(Number(toNumber(x).toFixed(2)));
const fPlain = (f: Frac) => (f.d === 1 ? String(f.n) : f.n + "/" + f.d);
const plainCalc = (c: Calculation) => fPlain(c.a) + " " + c.op + " " + fPlain(c.b);

// ---------------------------------------------------------------------------
// Entry points (called by engine.ts)
// ---------------------------------------------------------------------------

function practiceFor(skill: "linear-equation" | "fractions", avoid: string, seed: number): Practice | null {
  for (let i = 0; i < 12; i++) {
    const problem = makeProblem(skill, seed + i * 101);
    if (tidy(problem) === tidy(avoid)) continue;
    const e = skill === "linear-equation" ? readEquation(problem) : null;
    const c = skill === "fractions" ? readCalculation(problem) : null;
    const p = e && !("stop" in e) ? eqPlan(e) : c ? fractionPlan(c) : null;
    if (!p) continue;
    return {
      objective: skill, problem, prompt: p.kind === "solve" ? "Solve it, then check by putting your answer back in." : "Work it out. Give your answer in its lowest terms.",
      latex: "\\text{" + (p.kind === "solve" ? "Solve" : "Work out") + "} \\; " + p.latex, answer: p.expected.plain, answerLatex: p.expected.latex, hints: p.general.hints,
    };
  }
  return null;
}

/** A diagnosis for the tasks this module checks, or null to let the main engine try. */
export function diagnoseExact(input: { problem: string; attempt: string }, seed: number): Diagnosis | null {
  const e = readEquation(input.problem);
  if (e) {
    if ("stop" in e) return e.stop;
    const plan = eqPlan(e);
    const lines = judgeEquation(e, input.attempt);
    if (lines instanceof Ambiguous) return unclear(base(plan, "needs-clarification"), lines);
    return assemble(plan, lines, balance(e, null), practiceFor("linear-equation", input.problem, seed));
  }
  const c = readCalculation(input.problem);
  if (c) {
    const plan = fractionPlan(c);
    const lines = judgeFraction(c, input.attempt);
    if (lines instanceof Ambiguous) return unclear(base(plan, "needs-clarification"), lines);
    return assemble(plan, lines, bars(c, null), practiceFor("fractions", input.problem, seed));
  }
  return null;
}

/** Final answers a learner could plausibly reach by one known mistake. */
export function exactWrongAnswers(problem: string): string[] | null {
  const e = readEquation(problem);
  if (e) return "stop" in e ? [] : wrongMoves(e, e.v).flatMap((m) => { const r = rootOf(m.eq); return r ? [e.v + " = " + qPlain(r)] : []; });
  const c = readCalculation(problem);
  return c ? wrongFractions(c).map((w) => qPlain(w.value)) : null;
}
