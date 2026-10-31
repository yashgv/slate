/**
 * Numerical evaluation of parse.ts trees. Calculus is done numerically
 * (central differences, Simpson's rule, partial sums, two-sided limits), which
 * is what makes "these two sides agree at 16 sample points" a meaningful
 * check without a computer algebra system. It is evidence, not proof: the
 * checks built on it say so.
 */
import { Unsupported, type Node } from "./parse";

export type FnDef = { param: string; body: Node };

export type Env = {
  vars: Record<string, number>;
  fns: Record<string, FnDef>;
  /** Base of a bare \log. Natural by default; checks retry with 10. */
  logBase?: number;
  /** Evaluation steps left; nested integrals of sums must not hang the server. */
  budget: { left: number };
};

export const CONSTANTS: Record<string, number> = { pi: Math.PI, e: Math.E };

export function newEnv(vars: Record<string, number> = {}, fns: Record<string, FnDef> = {}, budget = 2_000_000): Env {
  return { vars, fns, budget: { left: budget } };
}

function factorial(n: number) {
  if (!Number.isInteger(n) || n < 0 || n > 170) return NaN;
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
}

function binom(n: number, r: number) {
  if (!Number.isInteger(n) || !Number.isInteger(r) || r < 0 || n < 0 || r > n) return r > n && r >= 0 ? 0 : NaN;
  let out = 1;
  for (let i = 1; i <= r; i++) out = (out * (n - r + i)) / i;
  return Math.round(out);
}

function callBuiltin(name: string, args: number[], env: Env): number {
  const [x, y] = args;
  switch (name) {
    case "sin": return Math.sin(x);
    case "cos": return Math.cos(x);
    case "tan": return Math.tan(x);
    case "sec": return 1 / Math.cos(x);
    case "csc": return 1 / Math.sin(x);
    case "cot": return 1 / Math.tan(x);
    case "arcsin": return Math.asin(x);
    case "arccos": return Math.acos(x);
    case "arctan": return Math.atan(x);
    case "sinh": return Math.sinh(x);
    case "cosh": return Math.cosh(x);
    case "tanh": return Math.tanh(x);
    case "ln": return Math.log(x);
    case "log":
      if (args.length > 1) return Math.log(x) / Math.log(y);
      return env.logBase ? Math.log(x) / Math.log(env.logBase) : Math.log(x);
    case "exp": return Math.exp(x);
    case "sqrt": return Math.sqrt(x);
    case "abs": return Math.abs(x);
    case "floor": return Math.floor(x);
    case "ceil": return Math.ceil(x);
    case "sign": return Math.sign(x);
    case "min": return Math.min(...args);
    case "max": return Math.max(...args);
    default: throw new Unsupported("function " + name);
  }
}

function withVar(env: Env, v: string, value: number): Env {
  return { ...env, vars: { ...env.vars, [v]: value } };
}

function derivative(f: (x: number) => number, x: number, order: number): number {
  const h = 1e-4 * Math.max(1, Math.abs(x));
  if (order === 1) return (f(x + h) - f(x - h)) / (2 * h);
  const h2 = 1e-3 * Math.max(1, Math.abs(x));
  return (f(x + h2) - 2 * f(x) + f(x - h2)) / (h2 * h2);
}

function simpson(f: (x: number) => number, a: number, b: number, n = 400): number {
  if (!Number.isFinite(a) || !Number.isFinite(b)) throw new Unsupported("improper integral");
  const h = (b - a) / n;
  let s = f(a) + f(b);
  for (let i = 1; i < n; i++) s += (i % 2 ? 4 : 2) * f(a + i * h);
  return (s * h) / 3;
}

function limit(f: (x: number) => number, to: number): number {
  if (to === Infinity || to === -Infinity) {
    const sgn = Math.sign(to);
    const a = f(sgn * 1e5);
    const b = f(sgn * 1e7);
    return close(a, b, 1e-3) ? b : NaN;
  }
  const near = (d: number) => [f(to - d), f(to + d)];
  const [l1, r1] = near(1e-4);
  const [l2, r2] = near(1e-6);
  if (![l1, r1, l2, r2].every(Number.isFinite)) return NaN;
  // Both sides, at two scales, must settle on the same value.
  if (!close(l2, r2, 1e-3) || !close((l1 + r1) / 2, (l2 + r2) / 2, 1e-2)) return NaN;
  return (l2 + r2) / 2;
}

function series(env: Env, node: Extract<Node, { k: "sum" | "prod" }>): number {
  const lo = evaluate(node.lo, env);
  const hi = evaluate(node.hi, env);
  if (!Number.isInteger(lo)) return NaN;
  const step = (acc: number, i: number) => {
    const t = evaluate(node.body, withVar(env, node.v, i));
    return node.k === "sum" ? acc + t : acc * t;
  };
  if (hi === Infinity) {
    if (node.k === "prod") throw new Unsupported("infinite product");
    let acc = 0;
    let at1 = NaN;
    for (let i = lo; i <= lo + 20_000; i++) {
      acc = step(acc, i);
      if (i === lo + 2_000) at1 = acc;
    }
    // A convergent series has settled by here; a divergent one has not.
    return close(at1, acc, 2e-3) ? acc : NaN;
  }
  if (!Number.isInteger(hi)) return NaN;
  if (hi - lo > 100_000) throw new Unsupported("sum too long");
  let acc = node.k === "sum" ? 0 : 1;
  for (let i = lo; i <= hi; i++) acc = step(acc, i);
  return acc;
}

export function close(a: number, b: number, rel: number): boolean {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return a === b;
  return Math.abs(a - b) <= rel * Math.max(1, Math.abs(a), Math.abs(b));
}

/** The value of `node` in `env`. NaN for points outside the domain; Unsupported for what cannot be computed. */
export function evaluate(node: Node, env: Env): number {
  if (--env.budget.left < 0) throw new Unsupported("too expensive to evaluate");
  switch (node.k) {
    case "num":
      return node.v;
    case "sym": {
      if (node.name in env.vars) return env.vars[node.name];
      if (node.name in CONSTANTS) return CONSTANTS[node.name];
      if (node.name === "__previous__") throw new Unsupported("continuation with no previous step");
      throw new Unsupported("unknown symbol " + node.name);
    }
    case "neg":
      return -evaluate(node.a, env);
    case "bin": {
      const a = evaluate(node.a, env);
      const b = evaluate(node.b, env);
      switch (node.op) {
        case "+": return a + b;
        case "-": return a - b;
        case "*": return a * b;
        case "/": return b === 0 ? NaN : a / b;
        case "^": {
          const r = Math.pow(a, b);
          // (-8)^(1/3): JavaScript says NaN, a maths teacher says -2.
          if (Number.isNaN(r) && a < 0) {
            const inv = 1 / b;
            if (Number.isInteger(Math.round(inv)) && Math.abs(inv - Math.round(inv)) < 1e-9 && Math.round(inv) % 2 === 1) {
              return -Math.pow(-a, b);
            }
          }
          return r;
        }
      }
      break;
    }
    case "fn":
      return callBuiltin(node.name, node.args.map((a) => evaluate(a, env)), env);
    case "apply": {
      const def = env.fns[node.name];
      if (def) {
        const call = (x: number) => evaluate(def.body, withVar(env, def.param, x));
        const at = evaluate(node.arg, env);
        if (node.primes === 0) return call(at);
        if (node.primes > 2) throw new Unsupported("third derivative");
        return derivative(call, at, node.primes);
      }
      if (node.primes) throw new Unsupported(node.name + "' of an undefined function");
      // Not a function: h(2 + h) is h * (2 + h).
      return evaluate({ k: "sym", name: node.name }, env) * evaluate(node.arg, env);
    }
    case "fact":
      return factorial(evaluate(node.a, env));
    case "abs":
      return Math.abs(evaluate(node.a, env));
    case "binom":
      return binom(evaluate(node.n, env), evaluate(node.r, env));
    case "deriv": {
      if (!(node.v in env.vars)) throw new Unsupported("derivative variable " + node.v + " has no value");
      const f = (x: number) => evaluate(node.body, withVar(env, node.v, x));
      return derivative(f, env.vars[node.v], node.order);
    }
    case "int": {
      const f = (x: number) => evaluate(node.body, withVar(env, node.v, x));
      return simpson(f, evaluate(node.lo, env), evaluate(node.hi, env));
    }
    case "sum":
    case "prod":
      return series(env, node);
    case "lim": {
      const f = (x: number) => evaluate(node.body, withVar(env, node.v, x));
      return limit(f, evaluate(node.to, env));
    }
  }
  throw new Unsupported("node");
}

/**
 * Symbols the expression needs a value for: not constants, not defined
 * functions, not variables bound by an integral, sum or limit.
 */
export function freeVars(node: Node, fns: Record<string, FnDef> = {}, bound: Set<string> = new Set()): Set<string> {
  const out = new Set<string>();
  const walk = (n: Node, b: Set<string>) => {
    switch (n.k) {
      case "num":
        return;
      case "sym":
        if (!b.has(n.name) && !(n.name in CONSTANTS) && n.name !== "__previous__") out.add(n.name);
        return;
      case "neg":
      case "fact":
      case "abs":
        return walk(n.a, b);
      case "bin":
        walk(n.a, b);
        return walk(n.b, b);
      case "fn":
        return n.args.forEach((a) => walk(a, b));
      case "apply":
        if (!fns[n.name] && !b.has(n.name)) out.add(n.name);
        return walk(n.arg, b);
      case "binom":
        walk(n.n, b);
        return walk(n.r, b);
      case "deriv":
        // d/dx f(x) still depends on x: it is evaluated at x.
        return walk(n.body, b);
      case "int":
      case "sum":
      case "prod": {
        walk(n.lo, b);
        walk(n.hi, b);
        return walk(n.body, new Set([...b, n.v]));
      }
      case "lim":
        walk(n.to, b);
        return walk(n.body, new Set([...b, n.v]));
    }
  };
  walk(node, bound);
  return out;
}

/** Does the tree use numerical calculus (so comparisons need a looser tolerance)? */
export function usesCalculus(node: Node): boolean {
  switch (node.k) {
    case "deriv":
    case "int":
    case "sum":
    case "prod":
    case "lim":
      return true;
    case "apply":
      return node.primes > 0 || usesCalculus(node.arg);
    case "neg":
    case "fact":
    case "abs":
      return usesCalculus(node.a);
    case "bin":
      return usesCalculus(node.a) || usesCalculus(node.b);
    case "fn":
      return node.args.some(usesCalculus);
    case "binom":
      return usesCalculus(node.n) || usesCalculus(node.r);
    default:
      return false;
  }
}

export function usesLog(node: Node): boolean {
  return JSON.stringify(node).includes('"name":"log"');
}

/** Deterministic PRNG (mulberry32) so a check gives the same answer every run. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
