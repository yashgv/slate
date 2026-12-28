/**
 * Linear equations and fractions: exact checking, and mistakes named only
 * when the learner's line is exactly what that mistake gives.
 */
import { describe, expect, it } from "vitest";
import { checkPractice, diagnose, possibleMistakes } from "@/lib/trace/engine";
import { makeProblem, SKILL_IDS } from "@/lib/trace/problems";

const run = (problem: string, attempt = "") => diagnose({ problem, attempt, confusing: "", note: "" }, { seed: 3 });
/** status, or the named mistake, or "error" when it is wrong with no known cause */
const verdict = (problem: string, attempt: string) => {
  const d = run(problem, attempt);
  return d.misconception?.id ?? d.status;
};

describe("linear equations", () => {
  it.each([
    ["Solve 2x + 3 = 11", "2x = 8\nx = 4", "correct"],
    ["Solve 2x + 3 = 11", "2x + 3 - 3 = 11 - 3\n2x = 8\nx = 8/2 = 4", "correct"],
    ["Solve 2x + 3 = 11", "4", "correct"],
    ["Solve 2x + 3 = 11", "4 = x", "correct"],
    ["Solve 2x + 3 = 11", "x = 4\n2(4) + 3 = 11", "correct"],
    ["Solve 2x + 3 = 11 for x", "x = 4", "correct"],
    ["solve the equation 3y = 7", "y = 7/3", "correct"],
    ["Solve 2x + 3 = 11", "2x = 8", "incomplete"],
    ["Solve 2x + 3 = 11", "x = 11 - 3 / 2", "error"],
    ["Solve 2x + 3 = 11", "2x = 14", "moved-without-sign"],
    ["Solve 2x + 3 = 11", "x = 7", "moved-without-sign"],
    ["Solve 5x - 4 = 11", "5x = 7", "moved-without-sign"],
    ["Solve 5x + 3 = 2x + 12", "7x = 9", "moved-without-sign"],
    ["Solve 5x + 3 = 2x + 12", "3x = 15", "moved-without-sign"],
    ["Solve 2x + 3 = 11", "2x = 11", "one-side-only"],
    ["Solve 5x = 30", "x = 30", "one-side-only"],
    ["Solve 5x = 30", "x = 25", "subtracted-not-divided"],
    ["Solve 5x = 30", "x = 150", "wrong-inverse"],
    ["Solve x/2 = 6", "x = 3", "wrong-inverse"],
    ["Solve 5x = 30", "x = 5/30", "division-flipped"],
    ["Solve -3x = 12", "x = 4", "lost-negative"],
    ["Solve 2(x + 3) = 16", "2x + 3 = 16", "distributed-first-only"],
    ["Solve 10 - 2(x - 3) = 4", "10 - 2x - 6 = 4", "distributed-sign"],
    ["Solve 10 - (x - 3) = 4", "10 - x - 3 = 4", "distributed-sign"],
  ])("%s with %j is %s", (p, a, want) => expect(verdict(p, a)).toBe(want));

  it("points at the first wrong line and checks nothing built on it", () => {
    const d = run("Solve 2x + 3 = 11", "2x + 3 = 11\n2x = 14\nx = 7");
    expect(d.firstError).toBe(1);
    expect(d.steps.map((s) => s.verdict)).toEqual(["given", "incorrect", "after-error"]);
    expect(d.evidence[0]).toContain("17");
    expect(d.scene).toMatchObject({ kind: "balance", student: 7, answer: 4 });
  });

  it("names nothing when two mistakes give the same line", () => {
    // 4x = 2: subtracting gives -2, but so does nothing else; 2x = 4 -> 8 is only "multiplied". 3x = 1 -> x = 3 is both flipped and multiplied.
    const d = run("Solve 3x = 1", "x = 3");
    expect(d.status).toBe("error");
    expect(d.misconception).toBeNull();
  });

  it("says what it cannot do", () => {
    expect(run("Solve x^2 - 5x + 6 = 0", "x = 2").status).toBe("unsupported");
    expect(run("Solve x + 2 = x + 3", "x = 1").status).toBe("unsupported");
    expect(run("Solve 1/2x + 3 = 5", "").status).toBe("needs-clarification");
    expect(run("Solve 2x + 3 = 11", "take away 3").status).toBe("needs-clarification");
  });
});

describe("fractions", () => {
  it.each([
    ["Work out 1/2 + 1/3", "3/6 + 2/6 = 5/6", "correct"],
    ["1/2 + 1/3", "5/6", "correct"],
    ["Work out 1/2 + 1/3", "2/5", "tops-and-bottoms"],
    ["Work out 1/2 + 1/3", "1/6 + 1/6 = 2/6", "bottoms-only"],
    ["Work out 1/4 + 1/4", "2/8", "tops-and-bottoms"],
    ["Work out 1/4 + 1/4", "2/4", "incomplete"],
    ["Work out 2/3 × 4/5", "8/15", "correct"],
    ["Work out 2/3 × 4/5", "10/12", "cross-multiplied"],
    ["Work out 1/2 ÷ 3/4", "1/2 × 4/3 = 4/6 = 2/3", "correct"],
    ["Work out 1/2 ÷ 3/4", "3/8", "not-flipped"],
    ["Work out 1/2 ÷ 3/4", "3/2", "flipped-first"],
    ["Work out 3/4 - 1/2", "0.25", "correct"],
    ["Work out 1/2 + 1/3", "7/9", "error"],
  ])("%s with %j is %s", (p, a, want) => expect(verdict(p, a)).toBe(want));
});

describe("algebra and calculus mistakes a class makes", () => {
  it.each([
    ["Simplify 3(x + 2) + 4x", "3x + 2 + 4x", "distributed-first-only"],
    ["Simplify 5(x + 2) - 3(x - 1)", "5x + 10 - 3x - 3", "distributed-sign"],
    ["Simplify 5x + 4 - 2x", "7x", "unlike-terms"],
    ["Factor x^2 - 5x + 6", "(x + 2)(x + 3)", "factor-signs"],
    ["Factor x^2 + 5x + 6", "(x + 1)(x + 6)", "factor-pair"],
    ["Factor x^2 + 5x + 6", "(x + 2)(x + 4)", "error"],
    ["Differentiate x^3 + 5", "3x^2 + 5", "constant-kept"],
    ["Differentiate x^3 + 5x", "3x^2 + 5x", "linear-term-kept"],
    ["Differentiate 2x^3 + 5x", "6x^3 + 5", "power-not-reduced"],
  ])("%s with %j is %s", (p, a, want) => expect(verdict(p, a)).toBe(want));
});

describe("generated problems, all skills", () => {
  const seeds = Array.from({ length: 40 }, (_, i) => i * 7919 + 1);
  it.each(SKILL_IDS)("%s: readable, right answers accepted, wrong answers never accepted", (skill) => {
    let named = 0;
    for (const seed of seeds) {
      const p = makeProblem(skill, seed);
      const d = run(p);
      expect(d.status, p).toBe("no-attempt");
      expect(d.objective?.id, p).toBe(skill);
      expect(run(p, d.expected!.plain).status, p + " <- " + d.expected!.plain).toBe("correct");
      expect(d.practice && checkPractice(d.practice, d.practice.answer).correct, d.practice?.problem).toBe(true);
      for (const m of possibleMistakes(p)) {
        named++;
        const w = run(p, m.answer);
        expect(w.status, p + " <- " + m.answer).toBe("error");
        expect(w.misconception?.id).toBe(m.id);
      }
    }
    expect(named).toBeGreaterThan(20);
  });
});
