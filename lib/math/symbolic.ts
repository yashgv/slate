/**
 * Symbolic helpers on the parser's expression trees (lib/math/parse.ts), for
 * Slate Trace:
 *
 *   - exact polynomials in several variables (expansion, factoring checks:
 *     two polynomials are equal coefficient by coefficient, not "probably");
 *   - symbolic differentiation of the elementary functions;
 *   - light simplification so results read like a textbook;
 *   - printers to LaTeX (for display) and plain syntax (for the browser's
 *     own evaluator, never JavaScript eval);
 *   - numeric equivalence at random points, for everything that is not a
 *     polynomial.
 *
 * Deliberately small: anything outside it throws Unsupported and the caller
 * reports the step as not verified rather than guessing.
 */
import { close, CONSTANTS, evaluate, freeVars, newEnv, rng } from "./evaluate";
import { Unsupported, type Node } from "./parse";

// ---------------------------------------------------------------------------
// Construction
// ---------------------------------------------------------------------------

export const num = (v: number): Node => ({ k: "num", v });
export const sym = (name: string): Node => ({ k: "sym", name });
export const add = (a: Node, b: Node): Node => ({ k: "bin", op: "+", a, b });
export const sub = (a: Node, b: Node): Node => ({ k: "bin", op: "-", a, b });
export const mul = (a: Node, b: Node): Node => ({ k: "bin", op: "*", a, b });
export const div = (a: Node, b: Node): Node => ({ k: "bin", op: "/", a, b });
export const pow = (a: Node, b: Node): Node => ({ k: "bin", op: "^", a, b });
export const fn = (name: string, a: Node): Node => ({ k: "fn", name, args: [a] });
export const neg = (a: Node): Node => ({ k: "neg", a });

// ---------------------------------------------------------------------------
// Polynomials: monomial key ("x^2*y", "" for the constant) -> coefficient
// ---------------------------------------------------------------------------

export type Poly = Map<string, number>;

const EPS = 1e-9;

function monoKey(powers: Record<string, number>): string {
  return Object.keys(powers).filter((v) => powers[v]).sort().map((v) => (powers[v] === 1 ? v : v + "^" + powers[v])).join("*");
}

function monoPowers(key: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const part of key ? key.split("*") : []) {
    const [v, p] = part.split("^");
    out[v] = Number(p ?? 1);
  }
  return out;
}

function clean(p: Poly): Poly {
  for (const [k, c] of p) if (Math.abs(c) < EPS) p.delete(k);
  return p;
}

function polyAdd(a: Poly, b: Poly, sign = 1): Poly {
  const out = new Map(a);
  for (const [k, c] of b) out.set(k, (out.get(k) ?? 0) + sign * c);
  return clean(out);
}

function polyMul(a: Poly, b: Poly): Poly {
  const out: Poly = new Map();
  for (const [ka, ca] of a) {
    for (const [kb, cb] of b) {
      const pa = monoPowers(ka);
      const pb = monoPowers(kb);
      for (const [v, e] of Object.entries(pb)) pa[v] = (pa[v] ?? 0) + e;
      const k = monoKey(pa);
      out.set(k, (out.get(k) ?? 0) + ca * cb);
    }
  }
  return clean(out);
}

/** The expression as an exact polynomial, or Unsupported when it is not one. */
export function toPoly(node: Node): Poly {
  switch (node.k) {
    case "num":
      return clean(new Map([["", node.v]]));
    case "sym":
      if (node.name in CONSTANTS) throw new Unsupported("constant " + node.name + " in a polynomial");
      return new Map([[node.name, 1]]);
    case "neg":
      return polyAdd(new Map(), toPoly(node.a), -1);
    case "apply":
      if (node.primes) throw new Unsupported("derivative inside a polynomial");
      return polyMul(new Map([[node.name, 1]]), toPoly(node.arg));
    case "bin": {
      if (node.op === "+") return polyAdd(toPoly(node.a), toPoly(node.b));
      if (node.op === "-") return polyAdd(toPoly(node.a), toPoly(node.b), -1);
      if (node.op === "*") return polyMul(toPoly(node.a), toPoly(node.b));
      if (node.op === "/") {
        const d = toPoly(node.b);
        if (d.size === 1 && d.has("") && d.get("") !== 0) return polyAdd(new Map(), toPoly(node.a), 1 / d.get("")!);
        throw new Unsupported("division by a non-constant");
      }
      const e = toPoly(node.b);
      const n = e.size === 0 ? 0 : e.size === 1 && e.has("") ? e.get("")! : NaN;
      if (!Number.isInteger(n) || n < 0 || n > 12) throw new Unsupported("power that is not a small whole number");
      let out: Poly = new Map([["", 1]]);
      const base = toPoly(node.a);
      for (let i = 0; i < n; i++) out = polyMul(out, base);
      return out;
    }
    default:
      throw new Unsupported(node.k + " in a polynomial");
  }
}

export function polyEqual(a: Poly, b: Poly): boolean {
  const d = polyAdd(a, b, -1);
  return d.size === 0;
}

/** Monomials whose coefficients differ: what the learner has, and what it should be. */
export function polyDiff(student: Poly, correct: Poly): { key: string; have: number; want: number }[] {
  const keys = new Set([...student.keys(), ...correct.keys()]);
  return [...keys]
    .map((key) => ({ key, have: student.get(key) ?? 0, want: correct.get(key) ?? 0 }))
    .filter((d) => Math.abs(d.have - d.want) > EPS)
    .sort((x, y) => degree(y.key) - degree(x.key) || x.key.localeCompare(y.key));
}

const degree = (key: string) => Object.values(monoPowers(key)).reduce((s, e) => s + e, 0);

/** Terms in textbook order: highest degree first. */
export function polyToNode(p: Poly): Node {
  const terms = [...p.entries()].sort((a, b) => degree(b[0]) - degree(a[0]) || a[0].localeCompare(b[0]));
  if (!terms.length) return num(0);
  let out: Node | null = null;
  for (const [key, c] of terms) {
    const mono = monomialNode(key, Math.abs(c));
    if (!out) out = c < 0 ? neg(mono) : mono;
    else out = c < 0 ? sub(out, mono) : add(out, mono);
  }
  return out!;
}

export function monomialNode(key: string, c: number): Node {
  const powers = monoPowers(key);
  let out: Node | null = null;
  for (const v of Object.keys(powers).sort()) {
    const f = powers[v] === 1 ? sym(v) : pow(sym(v), num(powers[v]));
    out = out ? mul(out, f) : f;
  }
  if (!out) return num(round(c));
  return c === 1 ? out : mul(num(round(c)), out);
}

const round = (v: number) => Math.round(v * 1e9) / 1e9;

// ---------------------------------------------------------------------------
// Differentiation
// ---------------------------------------------------------------------------

const isConst = (n: Node, v: string) => !freeVars(n).has(v);

/** d/dv of an expression, symbolically. Unsupported outside the elementary functions. */
export function diff(n: Node, v: string): Node {
  if (isConst(n, v)) return num(0);
  switch (n.k) {
    case "sym":
      return num(n.name === v ? 1 : 0);
    case "neg":
      return neg(diff(n.a, v));
    case "apply":
      if (n.primes) throw new Unsupported("derivative of a derivative");
      return mul(sym(n.name), diff(n.arg, v));
    case "bin": {
      const { a, b } = n;
      if (n.op === "+") return add(diff(a, v), diff(b, v));
      if (n.op === "-") return sub(diff(a, v), diff(b, v));
      if (n.op === "*") return add(mul(diff(a, v), b), mul(a, diff(b, v)));
      if (n.op === "/") return div(sub(mul(diff(a, v), b), mul(a, diff(b, v))), pow(b, num(2)));
      if (isConst(b, v)) return mul(mul(b, pow(a, sub(b, num(1)))), diff(a, v));
      // e^u: its own derivative, times u' (ln e = 1, so no stray factor).
      if (a.k === "sym" && a.name === "e") return mul(n, diff(b, v));
      if (isConst(a, v)) return mul(mul(n, fn("ln", a)), diff(b, v));
      throw new Unsupported("a variable in both base and exponent");
    }
    case "fn": {
      if (n.args.length !== 1) throw new Unsupported("derivative of " + n.name);
      const u = n.args[0];
      return mul(outerDerivative(n.name, u), diff(u, v));
    }
    case "abs":
      throw new Unsupported("derivative of |x|");
    default:
      throw new Unsupported("derivative of " + n.k);
  }
}

/** g'(u) for an elementary g: the outer function's derivative, at the inner one. */
export function outerDerivative(name: string, u: Node): Node {
  switch (name) {
    case "sin": return fn("cos", u);
    case "cos": return neg(fn("sin", u));
    case "tan": return pow(fn("sec", u), num(2));
    case "exp": return fn("exp", u);
    case "ln":
    case "log": return div(num(1), u);
    case "sqrt": return div(num(1), mul(num(2), fn("sqrt", u)));
    case "sinh": return fn("cosh", u);
    case "cosh": return fn("sinh", u);
    case "arctan": return div(num(1), add(num(1), pow(u, num(2))));
    default: throw new Unsupported("derivative of " + name);
  }
}

// ---------------------------------------------------------------------------
// Simplification: enough to read like a textbook, never a CAS
// ---------------------------------------------------------------------------

const isNum = (n: Node): n is { k: "num"; v: number } => n.k === "num";
/** A number equal to v. Not a type guard: "not 1" must not read as "not a number". */
const isVal = (n: Node, v: number): boolean => n.k === "num" && Math.abs(n.v - v) < EPS;

export function simplify(n: Node): Node {
  switch (n.k) {
    case "neg": {
      const a = simplify(n.a);
      if (isNum(a)) return num(-a.v);
      if (a.k === "neg") return a.a;
      return neg(a);
    }
    case "fn":
      return { ...n, args: n.args.map(simplify) };
    case "apply":
      return { ...n, arg: simplify(n.arg) };
    case "bin": {
      const a = simplify(n.a);
      const b = simplify(n.b);
      if (isNum(a) && isNum(b) && n.op !== "/") {
        const v = evaluate({ ...n, a, b }, newEnv());
        if (Number.isFinite(v) && Number.isInteger(round(v))) return num(round(v));
      }
      switch (n.op) {
        case "+":
          if (isVal(a, 0)) return b;
          if (isVal(b, 0)) return a;
          if (b.k === "neg") return simplify(sub(a, b.a));
          return add(a, b);
        case "-":
          if (isVal(b, 0)) return a;
          if (isVal(a, 0)) return simplify(neg(b));
          return sub(a, b);
        case "*": {
          if (isVal(a, 0) || isVal(b, 0)) return num(0);
          if (isVal(a, 1)) return b;
          if (isVal(b, 1)) return a;
          if (a.k === "neg") return simplify(neg(mul(a.a, b)));
          if (b.k === "neg") return simplify(neg(mul(a, b.a)));
          // Numbers to the front, and gathered: 2 * (3 * x) -> 6x, x * 2 -> 2x.
          if (isNum(b)) return simplify(mul(b, a));
          if (isNum(a) && b.k === "bin" && b.op === "*" && isNum(b.a)) return simplify(mul(num(a.v * b.a.v), b.b));
          if (!isNum(a) && b.k === "bin" && b.op === "*" && isNum(b.a)) return simplify(mul(b.a, mul(a, b.b)));
          if (a.k === "bin" && a.op === "*" && isNum(a.a)) return simplify(mul(a.a, mul(a.b, b)));
          if (a.k === "bin" && a.op === "/" && isVal(a.a, 1)) return div(b, a.b);
          if (isNum(a) && b.k === "bin" && b.op === "/" && isVal(b.a, 1)) return div(a, b.b);
          return ordered(mul(a, b));
        }
        case "/":
          if (isVal(b, 1)) return a;
          if (isVal(a, 0)) return num(0);
          return div(a, b);
        case "^":
          if (isVal(b, 1)) return a;
          if (isVal(b, 0)) return num(1);
          return pow(a, b);
      }
    }
  }
  return n;
}

/**
 * A product in textbook order: the number first, then variables and their
 * powers (alphabetical), then functions and brackets: 2x\cos(x^2), not
 * 2 \cos(x^2) x.
 */
function ordered(n: Node): Node {
  const factors: Node[] = [];
  const walk = (m: Node): void => {
    if (m.k === "bin" && m.op === "*") {
      walk(m.a);
      walk(m.b);
    } else factors.push(m);
  };
  walk(n);
  let coef = 1;
  const rest: Node[] = [];
  for (const f of factors) {
    if (isNum(f)) coef *= f.v;
    else rest.push(f);
  }
  const rank = (f: Node) => (f.k === "sym" || (f.k === "bin" && f.op === "^" && f.a.k === "sym") ? 0 : 1);
  const key = (f: Node) => (f.k === "sym" ? f.name : f.k === "bin" && f.a.k === "sym" ? f.a.name : "");
  rest.sort((p, q) => rank(p) - rank(q) || key(p).localeCompare(key(q)));
  let out: Node | null = null;
  for (const f of rest) out = out ? mul(out, f) : f;
  if (!out) return num(coef);
  if (coef === 1) return out;
  if (coef === -1) return neg(out);
  return coef < 0 ? neg(mul(num(-coef), out)) : mul(num(coef), out);
}

/**
 * A polynomial in textbook form when the expression is one, else the light
 * simplification. For display only: equality is always checked on the trees.
 */
export function pretty(n: Node): Node {
  try {
    return polyToNode(toPoly(n));
  } catch {
    return simplify(n);
  }
}

// ---------------------------------------------------------------------------
// Printing
// ---------------------------------------------------------------------------

const PREC: Record<string, number> = { "+": 1, "-": 1, "*": 2, "/": 2, "^": 4 };
/** A negative number binds like a unary minus: (-2)^2, 3 \cdot (-2). */
const prec = (n: Node) => (n.k === "bin" ? PREC[n.op] : n.k === "neg" || (n.k === "num" && n.v < 0) ? 1.5 : 5);

const fmtNum = (v: number) => {
  const r = round(v);
  return Number.isInteger(r) ? String(r) : String(Number(r.toPrecision(6)));
};

const LATEX_FN: Record<string, string> = {
  sin: "\\sin", cos: "\\cos", tan: "\\tan", sec: "\\sec", csc: "\\csc", cot: "\\cot", ln: "\\ln", log: "\\log",
  sinh: "\\sinh", cosh: "\\cosh", tanh: "\\tanh", arcsin: "\\arcsin", arccos: "\\arccos", arctan: "\\arctan",
};

/** An expression as LaTeX, with implicit multiplication where a textbook would use it. */
export function toLatex(n: Node): string {
  const wrap = (c: Node, min: number) => (prec(c) < min ? "\\left(" + toLatex(c) + "\\right)" : toLatex(c));
  switch (n.k) {
    case "num": return fmtNum(n.v);
    case "sym": return n.name === "pi" ? "\\pi" : n.name.length > 1 ? "\\" + n.name : n.name;
    case "neg": return "-" + wrap(n.a, 2);
    case "abs": return "\\left|" + toLatex(n.a) + "\\right|";
    case "apply": return n.name + "'".repeat(n.primes) + "\\left(" + toLatex(n.arg) + "\\right)";
    case "fn": {
      const [a] = n.args;
      if (n.name === "sqrt") return "\\sqrt{" + toLatex(a) + "}";
      if (n.name === "exp") return "e^{" + toLatex(a) + "}";
      if (n.name === "abs") return "\\left|" + toLatex(a) + "\\right|";
      const name = LATEX_FN[n.name] ?? "\\operatorname{" + n.name + "}";
      return name + "\\left(" + n.args.map(toLatex).join(", ") + "\\right)";
    }
    case "bin": {
      const { a, b } = n;
      if (n.op === "/") return "\\frac{" + toLatex(a) + "}{" + toLatex(b) + "}";
      if (n.op === "^") {
        const base = a.k === "fn" && a.name !== "sqrt" && a.name !== "exp" && isNum(b)
          ? (LATEX_FN[a.name] ?? a.name) + "^{" + toLatex(b) + "}\\left(" + toLatex(a.args[0]) + "\\right)"
          : null;
        return base ?? wrap(a, 5) + "^{" + toLatex(b) + "}";
      }
      if (n.op === "*") {
        // -6x, not (-6)x: a leading negative number is a minus sign.
        if (isNum(a) && a.v < 0) return "-" + toLatex(isVal(a, -1) ? b : mul(num(-a.v), b));
        const left = wrap(a, 2);
        // Products are associative: a(bc) needs no brackets.
        const right = b.k === "bin" && b.op === "*" ? toLatex(b) : wrap(b, 2.5);
        // 2x, 2\sin x, x\cos x read as products; 2 \cdot 3 and x \cdot 2 need the dot.
        const implicit = !isNum(b) && !(b.k === "neg") && !(b.k === "bin" && b.op === "*" && isNum(b.a));
        return left + (implicit ? " " : " \\cdot ") + right;
      }
      return toLatex(a) + " " + n.op + " " + wrap(b, 1.6);
    }
    default:
      throw new Unsupported("cannot print " + n.k);
  }
}

/** Plain syntax the browser's evaluator reads back (lib/math/parse.ts parsePlain). */
export function toPlain(n: Node): string {
  const wrap = (c: Node, min: number) => (prec(c) < min ? "(" + toPlain(c) + ")" : toPlain(c));
  switch (n.k) {
    case "num": return n.v < 0 ? "(" + fmtNum(n.v) + ")" : fmtNum(n.v);
    case "sym": return n.name;
    case "neg": return "-" + wrap(n.a, 2);
    case "abs": return "abs(" + toPlain(n.a) + ")";
    case "apply": return n.name + "*(" + toPlain(n.arg) + ")";
    case "fn": return n.name + "(" + n.args.map(toPlain).join(", ") + ")";
    case "bin": {
      if (n.op === "^") return wrap(n.a, 5) + "^(" + toPlain(n.b) + ")";
      if (n.op === "/") return wrap(n.a, 2) + "/" + wrap(n.b, 3);
      if (n.op === "*") return wrap(n.a, 2) + "*" + wrap(n.b, 2);
      return toPlain(n.a) + " " + n.op + " " + wrap(n.b, n.op === "-" ? 2 : 1);
    }
    default:
      throw new Unsupported("cannot print " + n.k);
  }
}

// ---------------------------------------------------------------------------
// Numeric equivalence
// ---------------------------------------------------------------------------

export type Equivalence = {
  verdict: "equal" | "different" | "unverified";
  at?: Record<string, number>;
  a?: number;
  b?: number;
  /** How many points were compared (a sample, not a proof, when verdict is "equal"). */
  points?: number;
};

/** Friendly points first, so a counterexample reads "at x = 1", then a fixed pseudo-random spread. */
const NICE = [1, 2, -1, 0.5, 3, -2, 1.5];

/**
 * Do two expressions agree as functions of their variables? Tested at
 * random points (fixed seed, so a verdict is reproducible); points where
 * either side is undefined are skipped. "different" carries a witness: the
 * point where they disagree and both values, for the learner to see.
 */
export function equivalent(a: Node, b: Node, vars?: string[]): Equivalence {
  const names = vars ?? [...new Set([...freeVars(a), ...freeVars(b)])];
  const rand = rng(names.join(",").length * 7919 + 17);
  let valid = 0;
  for (let i = 0; i < 40 && valid < 12; i++) {
    const at = Object.fromEntries(names.map((v, j) => [v, i < NICE.length ? NICE[(i + j) % NICE.length] : Math.round((rand() * 5 - 2.2) * 1000) / 1000]));
    let x: number;
    let y: number;
    try {
      x = evaluate(a, newEnv(at));
      y = evaluate(b, newEnv(at));
    } catch {
      continue;
    }
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    valid++;
    if (!close(x, y, 1e-7)) return { verdict: "different", at, a: x, b: y };
  }
  return { verdict: valid >= 5 ? "equal" : "unverified", points: valid };
}

/** Evaluate with the given variables, or NaN. */
export function valueAt(n: Node, at: Record<string, number>): number {
  try {
    const v = evaluate(n, newEnv(at));
    return Number.isFinite(v) ? v : NaN;
  } catch {
    return NaN;
  }
}
