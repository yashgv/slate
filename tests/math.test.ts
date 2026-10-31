import { describe, expect, it } from "vitest";
import { checkClaim, checkPlan, checkSteps, compareSides, lintLatex } from "@/lib/math/checks";
import { evaluate, newEnv } from "@/lib/math/evaluate";
import { parseLatex, parsePlain, Unsupported } from "@/lib/math/parse";
import { parsePlan } from "@/lib/schema";

const value = (latex: string, vars: Record<string, number> = {}) => evaluate(parseLatex(latex).sides[0], newEnv(vars));

describe("parse + evaluate", () => {
  it("reads the notation of a typical derivation", () => {
    expect(value(String.raw`\frac{(1+h)^2-1}{h}`, { h: 0.5 })).toBeCloseTo(2.5);
    expect(value(String.raw`2xy`, { x: 2, y: 3 })).toBe(12);
    expect(value(String.raw`\sqrt{16} + \sqrt[3]{8}`)).toBeCloseTo(6);
    expect(value(String.raw`\sin^2 x + \cos^2 x`, { x: 0.7 })).toBeCloseTo(1);
    expect(value(String.raw`\left| -3 \right| \cdot 2`)).toBe(6);
    expect(value(String.raw`e^{\ln 5}`)).toBeCloseTo(5);
    expect(value(String.raw`\binom{5}{2} + 3!`)).toBe(16);
  });

  it("follows LaTeX exponent rules exactly as MathTex renders them", () => {
    // x^10 is typeset as x^1 0, so it means 0 * x^1.
    expect(value("x^10", { x: 2 })).toBe(0);
    expect(value("x^{10}", { x: 2 })).toBe(1024);
  });

  it("does numerical calculus", () => {
    expect(value(String.raw`\int_0^2 x^2\,dx`)).toBeCloseTo(8 / 3, 6);
    expect(value(String.raw`\int_{0}^{\pi} \sin x \, dx`)).toBeCloseTo(2, 6);
    expect(value(String.raw`\sum_{k=1}^{10} k`)).toBe(55);
    expect(value(String.raw`\sum_{n=1}^{\infty} \frac{1}{2^n}`)).toBeCloseTo(1, 4);
    expect(value(String.raw`\lim_{h \to 0} \frac{(1+h)^2 - 1}{h}`)).toBeCloseTo(2, 4);
    expect(value(String.raw`\lim_{x \to \infty} \left(1 + \frac{1}{x}\right)^x`)).toBeCloseTo(Math.E, 3);
    expect(value(String.raw`\frac{d}{dx} x^3`, { x: 2 })).toBeCloseTo(12, 4);
  });

  it("treats h(2+h) as a product unless h is a defined function", () => {
    expect(value("h(2+h)", { h: 3 })).toBe(15);
  });

  it("parses plain syntax for interactive scenes", () => {
    expect(evaluate(parsePlain("a*x^2 + b"), newEnv({ a: 2, x: 3, b: 1 }))).toBe(19);
    expect(evaluate(parsePlain("sin(k*x)"), newEnv({ k: 2, x: Math.PI / 4 }))).toBeCloseTo(1);
    expect(evaluate(parsePlain("x**2"), newEnv({ x: 5 }))).toBe(25);
  });

  it("refuses notation it cannot evaluate instead of guessing", () => {
    expect(() => parseLatex(String.raw`\vec{v} \cdot \vec{w}`)).toThrow(Unsupported);
    expect(() => parseLatex(String.raw`1 + 2 + \cdots + n`)).toThrow(Unsupported);
    expect(() => parseLatex(String.raw`\int x\,dx`)).toThrow(Unsupported);
  });
});

describe("checks", () => {
  const verdict = (latex: string) => checkClaim(latex).status;

  it("passes true constant claims and fails false ones", () => {
    expect(verdict(String.raw`\int_0^2 x^2\,dx = \frac{8}{3}`)).toBe("passed");
    expect(verdict(String.raw`\int_0^2 x^2\,dx = 3`)).toBe("failed");
    expect(verdict(String.raw`\sum_{n=1}^{\infty} \frac{1}{n^2} = \frac{\pi^2}{6}`)).toBe("passed");
    expect(verdict(String.raw`\lim_{x \to 0} \frac{\sin x}{x} = 1`)).toBe("passed");
  });

  it("tests identities numerically", () => {
    expect(verdict(String.raw`(a+b)^2 = a^2 + 2ab + b^2`)).toBe("passed");
    expect(verdict(String.raw`(a+b)^2 = a^2 + b^2`)).toBe("failed");
    expect(verdict(String.raw`\sum_{k=1}^{n} k = \frac{n(n+1)}{2}`)).toBe("passed");
    expect(verdict(String.raw`\log(ab) = \log a + \log b`)).toBe("passed");
  });

  it("does not call an equation to solve wrong", () => {
    const a = parseLatex("2x + 3 = 7");
    const v = compareSides(a.sides[0], a.sides[1], {}, { strict: false });
    expect(v.status).toBe("warning");
    const known = compareSides(a.sides[0], a.sides[1], {}, { strict: false, known: { x: 2 } });
    expect(known.status).toBe("passed");
  });

  it("checks a derivation link by link", () => {
    const steps = checkSteps([
      { latex: String.raw`\frac{(1+h)^2-1}{h}`, relation: "start", why: "" },
      { latex: String.raw`= \frac{2h+h^2}{h}`, relation: "equals", why: "expand" },
      { latex: String.raw`= 2+h`, relation: "equals", why: "cancel h" },
      { latex: String.raw`2`, relation: "limit", why: "let h \\to 0" },
    ]);
    expect(steps.map((s) => s.status)).toEqual(["passed", "passed", "passed"]);

    const broken = checkSteps([
      { latex: String.raw`(x+1)^2`, relation: "start", why: "" },
      { latex: String.raw`x^2 + 1`, relation: "equals", why: "expand" },
    ]);
    expect(broken[0].status).toBe("failed");
    expect(broken[0].detail).toMatch(/differ/);
  });

  it("checks an equation-solving derivation against its solution", () => {
    const steps = checkSteps([
      { latex: "2x + 3 = 7", relation: "start", why: "" },
      { latex: "2x = 4", relation: "equals", why: "subtract 3" },
      { latex: "x = 2", relation: "equals", why: "divide by 2" },
    ]);
    expect(steps.every((s) => s.status === "passed")).toBe(true);

    const wrong = checkSteps([
      { latex: "2x + 3 = 7", relation: "start", why: "" },
      { latex: "2x = 10", relation: "equals", why: "add 3" },
      { latex: "x = 5", relation: "equals", why: "divide by 2" },
    ]);
    expect(wrong.some((s) => s.status === "failed")).toBe(true);
  });

  it("uses a function defined earlier in the lesson", () => {
    const plan = parsePlan({
      title: "Derivative",
      story: "s",
      scenes: [
        {
          id: 1,
          goal: "g",
          objects: [{ id: "graph", type: "Graph", content: "f(x) = x^2 on [0, 3]" }],
          equations: [String.raw`f'(1) = 2`, String.raw`f'(x) = 3x`],
        },
      ],
    });
    const { checks, plan: checked } = checkPlan(plan);
    const algebra = checks.filter((c) => c.kind === "algebra");
    expect(algebra.map((c) => c.status)).toEqual(["passed", "warning"]);
    expect(checks.find((c) => c.kind === "domain")?.status).toBe("passed");
    // A canvas is derived from the graph so the learner can explore it.
    expect(checked.scenes[0].interactive?.expr).toBe("x^2");
  });

  it("flags notation the renderer would have to repair", () => {
    expect(lintLatex(String.raw`\frac{1}{2`)).toContain("unbalanced braces");
    expect(lintLatex("x ≤ 2")[0]).toMatch(/unicode/);
    expect(lintLatex(String.raw`\frac{a}{b}`)).toEqual([]);
  });

  it("reports what it cannot check as unchecked, never passed", () => {
    expect(verdict(String.raw`\vec{a} \times \vec{b} = -\vec{b} \times \vec{a}`)).toBe("unchecked");
  });
});
