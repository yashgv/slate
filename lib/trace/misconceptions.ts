/**
 * Known wrong moves, each as the exact expression it produces. A learner's
 * step is matched against these by checking equality (exactly for
 * polynomials, at many points otherwise), never by pattern-matching text:
 * a misconception is named only when the learner's expression provably is
 * what that wrong move gives.
 */
import { freeVars } from "@/lib/math/evaluate";
import type { Node } from "@/lib/math/parse";
import { add, diff, mul, neg, num, outerDerivative, pow, pretty, simplify, sub, toLatex } from "@/lib/math/symbolic";
import type { Task } from "./input";

export type Candidate = { id: string; node: Node };

export type Misconception = {
  id: string;
  objective: string;
  title: string;
  /** Explanations at every depth; `t` holds the computed pieces of LaTeX. */
  summary: (t: Record<string, string>) => string;
  intuitive: (t: Record<string, string>) => string[];
  visual: (t: Record<string, string>) => string;
  formal: (t: Record<string, string>) => string[];
  hints: (t: Record<string, string>) => string[];
};

export const OBJECTIVES: Record<string, string> = {
  "expand-square": "Expanding a squared bracket",
  "expand-product": "Multiplying out brackets",
  "factor-quadratic": "Factoring a quadratic",
  simplify: "Simplifying expressions",
  "chain-rule": "The chain rule",
  "product-rule": "The product rule",
  "power-rule": "Differentiating powers",
  derivative: "Differentiation",
  substitution: "Substituting values",
};

// ---------------------------------------------------------------------------
// Structure of the problem
// ---------------------------------------------------------------------------

/** A + B as its two terms (A - B is A + (-B)), or null. */
export function twoTerms(n: Node): [Node, Node] | null {
  if (n.k !== "bin") return null;
  if (n.op === "+") return [n.a, n.b];
  if (n.op === "-") return [n.a, neg(n.b)];
  return null;
}

/** (A + B)^n with n = 2 or 3. */
export function binomialPower(n: Node): { a: Node; b: Node; n: number } | null {
  if (n.k !== "bin" || n.op !== "^" || n.b.k !== "num" || ![2, 3].includes(n.b.v)) return null;
  const t = twoTerms(n.a);
  return t ? { a: t[0], b: t[1], n: n.b.v } : null;
}

/** (A + B)(C + D). */
export function productOfSums(n: Node): { a: Node; b: Node; c: Node; d: Node } | null {
  if (n.k !== "bin" || n.op !== "*") return null;
  const l = twoTerms(n.a);
  const r = twoTerms(n.b);
  return l && r ? { a: l[0], b: l[1], c: r[0], d: r[1] } : null;
}

const isConst = (n: Node, v: string) => !freeVars(n).has(v);

/** g(h(x)) with a non-trivial inside: the chain rule's shape. */
export function composition(n: Node, v: string): { outer: string; inner: Node; power?: number } | null {
  if (n.k === "fn" && n.args.length === 1 && !isConst(n.args[0], v) && !(n.args[0].k === "sym")) {
    return { outer: n.name, inner: n.args[0] };
  }
  if (n.k === "bin" && n.op === "^" && n.b.k === "num" && !isConst(n.a, v) && n.a.k !== "sym") {
    return { outer: "pow", inner: n.a, power: n.b.v };
  }
  // e^(u): the exponential of a non-trivial inside.
  if (n.k === "bin" && n.op === "^" && n.a.k === "sym" && n.a.name === "e" && !isConst(n.b, v) && n.b.k !== "sym") {
    return { outer: "exp", inner: n.b };
  }
  return null;
}

/** f(x) g(x) with both factors depending on x. */
export function product(n: Node, v: string): { f: Node; g: Node } | null {
  if (n.k === "bin" && n.op === "*" && !isConst(n.a, v) && !isConst(n.b, v)) return { f: n.a, g: n.b };
  return null;
}

/** g'(u) for the outer function, including powers u^n -> n u^(n-1). */
export function outerAt(c: { outer: string; power?: number }, u: Node): Node {
  return c.outer === "pow" ? mul(num(c.power!), pow(u, num(c.power! - 1))) : outerDerivative(c.outer, u);
}

// ---------------------------------------------------------------------------
// Candidate wrong answers for a task
// ---------------------------------------------------------------------------

export function candidates(task: Task): Candidate[] {
  const e = task.expression;
  const v = task.variable;
  const out: Candidate[] = [];
  if (task.kind === "expand" || task.kind === "simplify") {
    const bp = binomialPower(e);
    if (bp && bp.n === 2) {
      const { a, b } = bp;
      out.push({ id: "missing-cross-term", node: add(pow(a, num(2)), pow(b, num(2))) });
      out.push({ id: "single-cross-term", node: add(add(pow(a, num(2)), mul(a, b)), pow(b, num(2))) });
      out.push({ id: "cross-term-sign", node: add(sub(pow(a, num(2)), mul(num(2), mul(a, b))), pow(b, num(2))) });
      out.push({ id: "last-term-sign", node: sub(add(pow(a, num(2)), mul(num(2), mul(a, b))), pow(b, num(2))) });
      out.push({ id: "doubled-not-squared", node: add(mul(num(2), a), mul(num(2), b)) });
      out.push({ id: "confused-with-difference-of-squares", node: sub(pow(a, num(2)), pow(b, num(2))) });
      out.push({ id: "last-term-not-squared", node: add(add(pow(a, num(2)), mul(num(2), mul(a, b))), b) });
      if (a.k === "bin" && a.op === "*" && a.a.k === "num" && a.a.v !== 1) {
        // (kx + b)^2 written as k x^2 + ...: the coefficient was not squared.
        out.push({ id: "coefficient-not-squared", node: add(add(mul(a.a, pow(a.b, num(2))), mul(num(2), mul(a, b))), pow(b, num(2))) });
      }
    }
    if (bp && bp.n === 3) out.push({ id: "missing-middle-terms", node: add(pow(bp.a, num(3)), pow(bp.b, num(3))) });
    const ps = productOfSums(e);
    if (ps) out.push({ id: "first-and-last-only", node: add(mul(ps.a, ps.c), mul(ps.b, ps.d)) });
  }
  if (task.kind === "evaluate" && task.at) {
    // A negative value put in without brackets: (-2)^2 read as -(2^2).
    const naive = bracketless(e, task.at);
    if (naive) out.push({ id: "negative-power-sign", node: naive });
    const times = powerAsTimes(e, task.at);
    if (times) out.push({ id: "power-as-multiplication", node: times });
  }
  if (task.kind === "differentiate") {
    const c = composition(e, v);
    if (c) {
      const du = diff(c.inner, v);
      out.push({ id: "forgot-inner-derivative", node: outerAt(c, c.inner) });
      out.push({ id: "outer-not-differentiated", node: mul(e, du) });
      out.push({ id: "outer-derivative-at-x", node: mul(outerAt(c, { k: "sym", name: v }), du) });
      out.push({ id: "derivative-of-inside-only", node: du });
      if (c.outer === "cos") out.push({ id: "cos-derivative-sign", node: neg(diff(e, v)) });
      if (c.outer === "pow") out.push({ id: "power-not-reduced", node: mul(mul(num(c.power!), e), du) });
    }
    const p = product(e, v);
    if (p) {
      out.push({ id: "product-of-derivatives", node: mul(diff(p.f, v), diff(p.g, v)) });
      out.push({ id: "product-rule-half", node: mul(diff(p.f, v), p.g) });
      out.push({ id: "product-rule-half", node: mul(p.f, diff(p.g, v)) });
    }
    // k x^n (k = 1 included): the power rule's two classic slips.
    const term = e.k === "bin" && e.op === "*" && e.a.k === "num" ? { k: e.a.v, p: e.b } : { k: 1, p: e };
    if (term.p.k === "bin" && term.p.op === "^" && term.p.a.k === "sym" && term.p.a.name === v && term.p.b.k === "num") {
      out.push({ id: "power-not-reduced", node: mul(num(term.k * term.p.b.v), term.p) });
      out.push({ id: "power-coefficient-dropped", node: mul(num(term.k), pow(term.p.a, num(term.p.b.v - 1))) });
    }
  }
  return out;
}

/** The expression with every x^n computed as n * x (a power read as a product), or null if it has no power. */
function powerAsTimes(n: Node, at: Record<string, number>): Node | null {
  let hit = false;
  const go = (m: Node): Node => {
    if (m.k === "bin" && m.op === "^" && m.a.k === "sym" && m.a.name in at && m.b.k === "num" && m.b.v >= 2) {
      hit = true;
      return mul(m.b, num(at[m.a.name]));
    }
    switch (m.k) {
      case "sym": return m.name in at ? num(at[m.name]) : m;
      case "neg": return { ...m, a: go(m.a) };
      case "bin": return { ...m, a: go(m.a), b: go(m.b) };
      case "fn": return { ...m, args: m.args.map(go) };
      default: return m;
    }
  };
  const out = go(n);
  return hit ? out : null;
}

/** The expression with negative values substituted without brackets, or null if no power is affected. */
function bracketless(n: Node, at: Record<string, number>): Node | null {
  let hit = false;
  const go = (m: Node): Node => {
    if (m.k === "bin" && m.op === "^" && m.a.k === "sym" && at[m.a.name] < 0) {
      hit = true;
      return neg(pow(num(-at[m.a.name]), go(m.b)));
    }
    switch (m.k) {
      case "sym": return m.name in at ? num(at[m.name]) : m;
      case "neg": return { ...m, a: go(m.a) };
      case "bin": return { ...m, a: go(m.a), b: go(m.b) };
      case "fn": return { ...m, args: m.args.map(go) };
      case "apply": return { ...m, arg: go(m.arg) };
      default: return m;
    }
  };
  const out = go(n);
  return hit ? out : null;
}

// ---------------------------------------------------------------------------
// The catalogue: what each wrong move is, explained at four depths
// ---------------------------------------------------------------------------

const square: Omit<Misconception, "id" | "title" | "summary"> = {
  objective: "expand-square",
  intuitive: (t) => [
    `$${t.problem}$ means $(${t.base})$ multiplied by itself, so every term meets every other term.`,
    `Picture a square with side $${t.base}$. It splits into a $${t.a}$-by-$${t.a}$ square, a $${t.b}$-by-$${t.b}$ square, and two $${t.a}$-by-$${t.b}$ rectangles. Those two rectangles are the cross term $${t.cross}$.`,
  ],
  visual: (t) => `Drag $${t.v}$: the whole square always has area $${t.problem}$. Your answer covers only part of it; the uncovered part is exactly the cross term $${t.cross}$, whatever $${t.v}$ is.`,
  formal: (t) => [
    "By the distributive law, $(a+b)^2 = (a+b)(a+b) = a^2 + ab + ba + b^2 = a^2 + 2ab + b^2$.",
    `With $a = ${t.a}$ and $b = ${t.b}$ the middle term is $2ab = ${t.cross}$.`,
    "The shortcut $(a+b)^2 = a^2 + b^2$ only holds when $2ab = 0$, that is when $a = 0$ or $b = 0$.",
  ],
  hints: (t) => [`Write $${t.problem}$ as $(${t.base})(${t.base})$ and multiply every term by every term.`, `How many times does the product $${t.a} \\cdot ${t.b}$ appear?`],
};

const chain: Omit<Misconception, "id" | "title" | "summary"> = {
  objective: "chain-rule",
  intuitive: (t) => [
    `$${t.problem}$ is a function inside a function: first $u = ${t.inner}$, then $${t.outerName}$ of $u$.`,
    `When $${t.v}$ nudges, $u$ changes at rate $${t.du}$, and the outside changes at rate $${t.gu}$ per unit of $u$. Rates through a chain multiply, like gears: the total rate is $${t.gu} \\cdot ${t.du}$.`,
  ],
  visual: (t) => `Slide $${t.v}$ along the curve. The tangent's true slope always equals the outside's rate times the inside's rate. The readout shows both factors and their product next to the slope your formula gives.`,
  formal: (t) => [
    "Chain rule: if $y = g(u)$ and $u = h(x)$, then $\\dfrac{dy}{dx} = \\dfrac{dy}{du} \\cdot \\dfrac{du}{dx} = g'(h(x))\\, h'(x)$.",
    `Here $g'(u) = ${t.gu}$ and $h'(${t.v}) = ${t.du}$, so $\\dfrac{dy}{d${t.v}} = ${t.answer}$.`,
  ],
  hints: (t) => [`Name the inside: $u = ${t.inner}$. What is $\\dfrac{du}{d${t.v}}$?`, `Differentiate the outside as if $u$ were the variable, then multiply by $\\dfrac{du}{d${t.v}}$.`],
};

const productRule: Omit<Misconception, "id" | "title" | "summary"> = {
  objective: "product-rule",
  intuitive: (t) => [
    `$${t.problem}$ is two changing things multiplied. Think of a rectangle with sides $f = ${t.f}$ and $g = ${t.g}$.`,
    "When the input nudges, the area grows along both sides: one strip from $f$ changing (times $g$), another from $g$ changing (times $f$). You need both strips.",
  ],
  visual: (t) => `Slide $${t.v}$: compare the curve's true slope with the slope your formula predicts. The product rule's two terms add up to the true slope at every point.`,
  formal: (t) => [
    "Product rule: $(fg)' = f'g + fg'$. It is not $f'g'$: units alone show why, since $f'g'$ has the wrong dimensions.",
    `Here $f' = ${t.df}$ and $g' = ${t.dg}$, so the derivative is $${t.answer}$.`,
  ],
  hints: (t) => [`Write $f = ${t.f}$ and $g = ${t.g}$, and find $f'$ and $g'$ separately.`, "Use $f'g + fg'$: two terms, each with one derivative."],
};

const power: Omit<Misconception, "id" | "title" | "summary"> = {
  objective: "power-rule",
  intuitive: (t) => ["For $x^n$, the exponent comes down in front and the power drops by one: $nx^{n-1}$.", `So the derivative of $${t.problem}$ is $${t.answer}$.`],
  visual: (t) => `Slide $${t.v}$: the tangent's slope matches $${t.answer}$ everywhere, not your formula.`,
  formal: () => ["$\\dfrac{d}{dx} x^n = \\lim_{h \\to 0} \\dfrac{(x+h)^n - x^n}{h} = n x^{n-1}$, from the binomial expansion of $(x+h)^n$."],
  hints: () => ["Bring the exponent down in front.", "Then reduce the exponent by one."],
};

export const CATALOGUE: Record<string, Misconception> = {
  "missing-cross-term": {
    ...square, id: "missing-cross-term", title: "Missing the cross term",
    summary: (t) => `You squared each term on its own. Squaring a sum also creates the cross term $2 \\cdot ${t.a} \\cdot ${t.b} = ${t.cross}$.`,
  },
  "single-cross-term": {
    ...square, id: "single-cross-term", title: "Only one cross term",
    summary: (t) => `There are two cross terms, $${t.a} \\cdot ${t.b}$ and $${t.b} \\cdot ${t.a}$, so the middle term is $${t.cross}$, not half of it.`,
  },
  "cross-term-sign": {
    ...square, id: "cross-term-sign", title: "Wrong sign on the middle term",
    summary: (t) => `The middle term takes the sign of $2 \\cdot ${t.a} \\cdot ${t.b}$, which is $${t.cross}$.`,
  },
  "last-term-sign": {
    ...square, id: "last-term-sign", title: "A square can't be negative",
    summary: (t) => `The last term is $(${t.b})^2$, a square, so it is $+${t.b2}$ whatever the sign inside the bracket.`,
  },
  "doubled-not-squared": {
    ...square, id: "doubled-not-squared", title: "Doubled instead of squared",
    summary: (t) => `Squaring means multiplying by itself, not by 2: $${t.problem}$ is $(${t.base})(${t.base})$.`,
  },
  "last-term-not-squared": {
    ...square, id: "last-term-not-squared", title: "The last term wasn't squared",
    summary: (t) => `The last term is $(${t.b})^2 = ${t.b2}$, not $${t.b}$.`,
  },
  "coefficient-not-squared": {
    ...square, id: "coefficient-not-squared", title: "Squared the variable but not its coefficient",
    summary: (t) => `$(${t.a})^2$ squares everything inside: the number too. It is $${t.a2}$.`,
  },
  "missing-middle-terms": {
    ...square, id: "missing-middle-terms", title: "Missing the middle terms",
    summary: (t) => `Cubing a sum creates middle terms too: $(a+b)^3 = a^3 + 3a^2b + 3ab^2 + b^3$. For $${t.problem}$ that is $${t.answer}$.`,
    formal: () => ["$(a+b)^3 = (a+b)(a+b)^2 = (a+b)(a^2 + 2ab + b^2) = a^3 + 3a^2 b + 3ab^2 + b^3$."],
  },
  "first-and-last-only": {
    ...square, objective: "expand-product", id: "first-and-last-only", title: "Only the first and last terms",
    summary: (t) => `Every term in the first bracket multiplies every term in the second: four products, not two. The missing ones give $${t.cross}$.`,
    intuitive: (t) => [`$${t.problem}$ is a rectangle split into four pieces. Each piece is one term of the first bracket times one term of the second.`, `You kept two of the four pieces. The other two add up to $${t.cross}$.`],
    formal: () => ["By the distributive law, $(a+b)(c+d) = ac + ad + bc + bd$: every pairing appears once."],
    hints: () => ["Multiply the first term of the left bracket by both terms on the right, then the second term by both.", "You should get four products before collecting."],
  },
  "forgot-inner-derivative": {
    ...chain, id: "forgot-inner-derivative", title: "Forgot to multiply by the inside's derivative",
    summary: (t) => `You differentiated the outside, giving $${t.gu}$, but stopped there. The chain rule also multiplies by the derivative of the inside, $${t.du}$.`,
  },
  "outer-not-differentiated": {
    ...chain, id: "outer-not-differentiated", title: "Kept the outside function as it was",
    summary: (t) => `You multiplied by the inside's derivative $${t.du}$, but the outside must be differentiated too: it becomes $${t.gu}$.`,
  },
  "outer-derivative-at-x": {
    ...chain, id: "outer-derivative-at-x", title: "Evaluated the outside's derivative at x, not at the inside",
    summary: (t) => `The outside's derivative is evaluated at the inside, $u = ${t.inner}$: it is $${t.gu}$, not the same function of $${t.v}$ alone.`,
  },
  "derivative-of-inside-only": {
    ...chain, id: "derivative-of-inside-only", title: "Differentiated only the inside",
    summary: (t) => `The inside's derivative $${t.du}$ is only one factor. It multiplies the outside's derivative, $${t.gu}$.`,
  },
  "cos-derivative-sign": {
    ...chain, id: "cos-derivative-sign", title: "Sign of the derivative of cos",
    summary: () => "The derivative of $\\cos u$ is $-\\sin u$: cosine falls where sine is positive.",
  },
  "power-not-reduced": {
    ...power, id: "power-not-reduced", title: "The power wasn't reduced",
    summary: (t) => `When the exponent comes down, the power drops by one: the result is $${t.answer}$.`,
  },
  "power-coefficient-dropped": {
    ...power, id: "power-coefficient-dropped", title: "The exponent didn't come down in front",
    summary: (t) => `The power rule brings the exponent down as a factor: $${t.answer}$.`,
  },
  "confused-with-difference-of-squares": {
    ...square, id: "confused-with-difference-of-squares", title: "Mixed up with the difference of two squares",
    summary: (t) => `$a^2 - b^2$ is what you get from $(a+b)(a-b)$, two different brackets. A square is one bracket times itself: $${t.problem} = ${t.answer}$, with the cross term $${t.cross}$.`,
  },
  "power-as-multiplication": {
    objective: "substitution", id: "power-as-multiplication", title: "A power read as multiplication",
    summary: () => "A power multiplies the number by itself: $x^3 = x \\cdot x \\cdot x$, not $3 \\cdot x$.",
    intuitive: () => ["The small raised number counts how many copies of the base are multiplied together.", "So $2^3 = 2 \\cdot 2 \\cdot 2 = 8$, while $3 \\cdot 2 = 6$."],
    visual: () => "Move the input: the power step grows much faster than three times the input.",
    formal: () => ["For a whole number $n$, $x^n$ is defined as the product of $n$ factors of $x$."],
    hints: () => ["Write the power out as a product before calculating.", "How many copies of the number are you multiplying?"],
  },
  "negative-power-sign": {
    objective: "substitution", id: "negative-power-sign", title: "A negative number lost its brackets",
    summary: (t) => `When you substitute a negative number into a power, keep it in brackets: $(${t.val})^2 = ${t.valSq}$, but $${t.val}^2$ would mean $-(${t.abs}^2) = -${t.valSq}$.`,
    intuitive: () => ["Squaring multiplies a number by itself. A negative times a negative is positive, so the square of a negative number is positive.", "The brackets keep the minus sign attached to the number while it is squared."],
    visual: () => "Move the input below zero: the power step stays positive, because it squares the whole value, sign included.",
    formal: () => ["By convention exponentiation binds tighter than negation: $-a^2 = -(a^2)$. Substituting $x = -a$ into $x^2$ gives $(-a)^2 = a^2$."],
    hints: () => ["Write the substituted value in brackets before doing anything else.", "What is (−2) × (−2)?"],
  },
  "product-of-derivatives": {
    ...productRule, id: "product-of-derivatives", title: "Multiplied the two derivatives",
    summary: () => "The derivative of a product is not the product of the derivatives. It is $f'g + fg'$: two terms.",
  },
  "product-rule-half": {
    ...productRule, id: "product-rule-half", title: "Only half of the product rule",
    summary: () => "You have one of the two terms. The product rule is $f'g + fg'$: each factor takes its turn being differentiated.",
  },
};

/** The LaTeX pieces the explanations need, computed from the task. */
export function pieces(task: Task, answer: Node): Record<string, string> {
  const e = task.expression;
  const v = task.variable;
  const t: Record<string, string> = { problem: toLatex(e), v, answer: toLatex(answer) };
  const bp = binomialPower(e);
  if (bp) {
    t.a = toLatex(simplify(bp.a));
    t.b = toLatex(simplify(bp.b));
    t.base = toLatex(e.k === "bin" ? e.a : e);
    t.cross = toLatex(pretty(mul(num(2), mul(bp.a, bp.b))));
    t.a2 = toLatex(pretty(pow(bp.a, num(2))));
    t.b2 = toLatex(pretty(pow(bp.b, num(2))));
  }
  const ps = productOfSums(e);
  if (ps) {
    t.cross = toLatex(pretty(add(mul(ps.a, ps.d), mul(ps.b, ps.c))));
  }
  const neg0 = Object.values(task.at ?? {}).find((x) => x < 0);
  if (neg0 !== undefined) {
    t.val = String(neg0);
    t.abs = String(-neg0);
    t.valSq = String(neg0 * neg0);
  }
  const c = task.kind === "differentiate" ? composition(e, v) : null;
  if (c) {
    t.inner = toLatex(c.inner);
    t.du = toLatex(pretty(diff(c.inner, v)));
    t.gu = toLatex(simplify(outerAt(c, c.inner)));
    t.outerName = c.outer === "pow" ? "the power " + c.power : "\\" + c.outer;
  }
  const p = task.kind === "differentiate" ? product(e, v) : null;
  if (p) {
    t.f = toLatex(p.f);
    t.g = toLatex(p.g);
    t.df = toLatex(simplify(diff(p.f, v)));
    t.dg = toLatex(simplify(diff(p.g, v)));
  }
  return t;
}
