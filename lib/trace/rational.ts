/**
 * Exact fractions, and expressions of the form ax + b with exact a and b.
 * What makes the equation and fraction checkers proofs, not samples.
 */
import type { Node } from "@/lib/math/parse";
import { add, div, mul, neg, num, sub, sym } from "@/lib/math/symbolic";

export type Q = { n: number; d: number };
/** a * variable + b */
export type Linear = { a: Q; b: Q };

/** The expression is outside what this module can compute exactly. */
export class NotLinear extends Error {}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : Math.abs(a));

export function q(n: number, d = 1): Q {
  if (!d) throw new NotLinear("division by zero");
  if (!Number.isSafeInteger(n) || !Number.isSafeInteger(d)) throw new NotLinear("numbers too large to check exactly");
  const g = gcd(n, d) || 1;
  const s = d < 0 ? -1 : 1;
  return { n: (s * n) / g + 0, d: (s * d) / g };
}

/** 0.25 as 1/4: decimals a learner writes are exact, floats are not. */
export function fromNumber(v: number): Q {
  if (Number.isInteger(v)) return q(v);
  for (let k = 1, p = 10; k <= 6; k++, p *= 10) {
    const m = Math.round(v * p);
    if (Math.abs(m / p - v) < 1e-12) return q(m, p);
  }
  throw new NotLinear("too many decimal places to check exactly");
}

export const ZERO = q(0);
export const ONE = q(1);
export const qadd = (x: Q, y: Q) => q(x.n * y.d + y.n * x.d, x.d * y.d);
export const qneg = (x: Q) => q(-x.n, x.d);
export const qsub = (x: Q, y: Q) => qadd(x, qneg(y));
export const qmul = (x: Q, y: Q) => q(x.n * y.n, x.d * y.d);
export const qdiv = (x: Q, y: Q) => q(x.n * y.d, x.d * y.n);
export const qeq = (x: Q, y: Q) => x.n === y.n && x.d === y.d;
export const isZero = (x: Q) => x.n === 0;
export const toNumber = (x: Q) => x.n / x.d;

/**
 * A computed value the way a person would write it: 6.5 stays a decimal, 1.2857... is 9/7. Rounding
 * it instead would ask a class to check a number that doesn't check.
 */
export function tidyValue(v: number): Q | number {
  if (Math.abs(v * 100 - Math.round(v * 100)) < 1e-9) return Math.round(v * 100) / 100;
  for (let d = 3; d <= 200; d++) if (Math.abs(v * d - Math.round(v * d)) < 1e-9) return q(Math.round(v * d), d);
  return Number(v.toFixed(2));
}

/** For the learner's eyes and for their keyboard: "7/3", "-4". */
export const qPlain = (x: Q) => (x.d === 1 ? String(x.n) : x.n + "/" + x.d);
export const qLatex = (x: Q) => (x.d === 1 ? String(x.n) : (x.n < 0 ? "-" : "") + "\\frac{" + Math.abs(x.n) + "}{" + x.d + "}");
export function qNode(x: Q): Node {
  if (x.d === 1) return num(x.n);
  const f = div(num(Math.abs(x.n)), num(x.d));
  return x.n < 0 ? neg(f) : f;
}

/** ax + b as it would be written: "2x + 3", "-x", "5". */
export function linearNode(l: Linear, v: string): Node {
  if (isZero(l.a)) return qNode(l.b);
  const abs = q(Math.abs(l.a.n), l.a.d);
  const term = qeq(abs, ONE) ? sym(v) : mul(qNode(abs), sym(v));
  const lead = l.a.n < 0 ? neg(term) : term;
  if (isZero(l.b)) return lead;
  return l.b.n > 0 ? add(lead, qNode(l.b)) : sub(lead, qNode(qneg(l.b)));
}

/** Read an expression as ax + b, exactly. Throws NotLinear for anything else. */
export function linear(n: Node, v: string): Linear {
  const constant = (b: Q): Linear => ({ a: ZERO, b });
  switch (n.k) {
    case "num": return constant(fromNumber(n.v));
    case "sym":
      if (n.name !== v) throw new NotLinear("another letter: " + n.name);
      return { a: ONE, b: ZERO };
    case "neg": {
      const x = linear(n.a, v);
      return { a: qneg(x.a), b: qneg(x.b) };
    }
    case "bin": {
      const x = linear(n.a, v);
      const y = linear(n.b, v);
      switch (n.op) {
        case "+": return { a: qadd(x.a, y.a), b: qadd(x.b, y.b) };
        case "-": return { a: qsub(x.a, y.a), b: qsub(x.b, y.b) };
        case "*":
          if (isZero(x.a)) return { a: qmul(x.b, y.a), b: qmul(x.b, y.b) };
          if (isZero(y.a)) return { a: qmul(y.b, x.a), b: qmul(y.b, x.b) };
          throw new NotLinear("the unknown is multiplied by itself");
        case "/":
          if (!isZero(y.a)) throw new NotLinear("the unknown is in a denominator");
          return { a: qdiv(x.a, y.b), b: qdiv(x.b, y.b) };
        case "^": {
          if (!isZero(y.a) || y.b.d !== 1 || y.b.n < 0 || y.b.n > 8) throw new NotLinear("a power I can't check exactly");
          if (y.b.n === 1) return x;
          if (!isZero(x.a)) throw new NotLinear("the unknown has a power");
          let r = ONE;
          for (let i = 0; i < y.b.n; i++) r = qmul(r, x.b);
          return constant(r);
        }
      }
    }
  }
  throw new NotLinear("not a linear expression");
}
