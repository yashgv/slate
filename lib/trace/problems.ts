/**
 * Problem templates by skill. Pure and seeded: the same seed gives the same
 * problem, so a suggested warm-up does not change when the page reloads.
 */
import { rng } from "@/lib/math/evaluate";

export const SKILL_IDS = [
  "fractions", "substitution", "simplify", "linear-equation", "expand-product", "expand-square", "factor-quadratic",
  "power-rule", "derivative", "product-rule", "chain-rule",
] as const;
export type SkillId = (typeof SKILL_IDS)[number];
export const isSkill = (s: unknown): s is SkillId => (SKILL_IDS as readonly unknown[]).includes(s);

export function makeProblem(skill: SkillId, seed: number): string {
  const r = rng(seed >>> 0);
  // The first draws of nearby seeds are alike: skip a few.
  for (let i = 0; i < 5; i++) r();
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(r() * xs.length) % xs.length];
  const int = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
  const signed = (n: number) => (n < 0 ? "- " + -n : "+ " + n);
  switch (skill) {
    case "fractions": {
      const [b, d] = pick([[2, 3], [3, 4], [2, 5], [3, 5], [4, 5], [2, 7], [4, 6], [3, 7], [5, 6], [3, 8]]);
      const op = pick(["+", "+", "-", "×", "÷"]);
      let a = int(1, b - 1);
      let c = int(1, d - 1);
      if (op === "-" && a * d <= c * b) [a, c] = [b - 1, 1];
      return "Work out " + a + "/" + b + " " + op + " " + c + "/" + d;
    }
    case "substitution": {
      const x = pick([-5, -4, -3, -2, 3, 4]);
      return "Evaluate " + pick([
        "x^2 " + signed(int(2, 6)) + "x", int(2, 4) + "x^2 - " + int(2, 5) + "x", "x^2 - " + int(2, 6) + "x + " + int(1, 9), int(5, 20) + " - x^2",
      ]) + " when x = " + x;
    }
    case "simplify":
      return "Simplify " + pick([
        int(2, 6) + "(x + " + int(2, 7) + ") + " + int(2, 6) + "x", int(3, 7) + "x + " + int(2, 9) + " - " + int(1, 2) + "x",
        int(2, 5) + "(x + " + int(2, 6) + ") - " + int(2, 5) + "(x - " + int(1, 5) + ")",
      ]);
    case "linear-equation": {
      const a = int(2, 6);
      const root = pick([-3, -2, 2, 3, 4, 5, 6, 7]);
      const b = pick([-9, -7, -5, -4, -3, 3, 4, 5, 7, 9]);
      switch (int(0, 3)) {
        case 0:
        case 1: return "Solve " + a + "x " + signed(b) + " = " + (a * root + b);
        case 2: {
          const c = int(1, a - 1);
          return "Solve " + a + "x " + signed(b) + " = " + (c === 1 ? "" : c) + "x " + signed((a - c) * root + b || 0);
        }
        default: return "Solve " + a + "(x " + signed(b) + ") = " + a * (root + b);
      }
    }
    case "expand-product":
      return "Expand (x " + signed(pick([-4, -3, -2, 1, 2, 3])) + ")(x " + signed(pick([-7, -6, -5, 4, 5, 6, 7])) + ")";
    case "expand-square":
      return "Expand " + pick(["(x + " + int(3, 9) + ")^2", "(x - " + int(3, 9) + ")^2", "(" + int(2, 5) + "x + " + int(1, 5) + ")^2", "(" + int(2, 4) + "x - " + int(1, 5) + ")^2"]);
    case "factor-quadratic": {
      const p = int(1, 4);
      const s = int(5, 8);
      return "Factor x^2 " + pick(["+ " + (p + s) + "x + " + p * s, "- " + (p + s) + "x + " + p * s, "+ " + (s - p) + "x - " + p * s]);
    }
    case "power-rule":
      return "Differentiate x^" + int(3, 9);
    case "derivative":
      return "Differentiate " + pick([int(2, 6) + "x^" + int(2, 5) + " + " + int(2, 9) + "x", "x^" + int(3, 6) + " - " + int(2, 7) + "x^2", int(2, 5) + "x^3 + " + int(2, 9)]);
    case "product-rule":
      return "Differentiate " + pick(["x^" + int(2, 4) + " sin(x)", "x^" + int(2, 4) + " cos(x)", "x^" + int(2, 4) + " exp(x)", "x^" + int(2, 4) + " ln(x)"]);
    case "chain-rule":
      return "Differentiate " + pick(["sin(" + int(2, 6) + "x)", "cos(x^" + int(2, 3) + ")", "(" + int(2, 5) + "x + " + int(1, 6) + ")^" + int(3, 6), "exp(x^2 + " + int(1, 5) + ")", "sin(x^2 + " + int(1, 5) + ")"]);
  }
}
