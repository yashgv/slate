/**
 * The classroom warm-up: grouping, what the board may show, before and after,
 * what comes next, and the rules that keep students' work private.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "slate-class-"));

const S = await import("@/lib/class/store");
const M = await import("@/lib/class/model");
const { sampleClass } = await import("@/lib/class/simulate");
const { possibleMistakes } = await import("@/lib/trace/engine");
const { SKILL_IDS } = await import("@/lib/trace/problems");
const { getDb } = await import("@/lib/db");

const T = ["teacher_aaaaaaaaaaaaaaaaaaaaaaaa"];
const OTHER = ["teacher_bbbbbbbbbbbbbbbbbbbbbbbb"];
const kid = (i: number) => "student_" + String(i).padStart(24, "0");

/** A warm-up with these first answers in. */
function start(problem: string, attempts: string[], mistake?: string) {
  const c = S.createClass(T[0], T, { name: "Year 9", skill: "expand-square" });
  const w = S.createWarmup(T, { classId: c.id, problem, mistake });
  attempts.forEach((attempt, i) => {
    S.join(w, kid(i), { nickname: "Kid " + i });
    S.answer(w, kid(i), { round: 1, attempt });
  });
  return { c, w };
}

describe("grouping", () => {
  it("sorts answers by what went wrong, correct first, then the biggest mistake", () => {
    const P = "Expand (x + 3)^2";
    const g = M.groupOutcomes(["x^2 + 9", "x^2 + 6x + 9", "x^2+9", "x^2 + 3x + 9", "x^2 + 7x", "", "(x+3)(x+3)", "dunno", "x^2 + 7"].map((a) => M.outcomeOf(P, a)));
    expect(g.map((x) => [x.key, x.count])).toEqual([["correct", 1], ["missing-cross-term", 2], ["single-cross-term", 1], ["other", 2], ["unfinished", 1], ["unsure", 1], ["review", 1]]);
    expect(g[1].examples).toEqual([{ latex: "x^{2} + 9", count: 2 }]);
  });

  it("never projects letters the problem doesn't use, but still counts the answer", () => {
    const rude = M.outcomeOf("Expand (x + 3)^2", "f u c k");
    expect(rude.kind).toBe("review");
    expect(rude.latex).toBeNull();
    const c = M.closeup("Expand (x + 3)^2", "f u c k");
    expect(JSON.stringify(c)).not.toMatch(/f\s*\*?\s*u\s*\*?\s*c/);
    expect(M.safeForBoard("Solve 2y + 1 = 7", "2y = 6")).toBe(true);
  });

  it("asks a question the class can check in their heads", () => {
    expect(M.closeup("Expand (x + 3)^2", "x^2 + 9").ask).toContain("x = 1");
    expect(M.closeup("Solve 2x + 3 = 11", "x = 7").ask).toContain("x = 7");
  });
});

describe("a warm-up from start to finish", () => {
  const { c, w } = start("Expand (x + 3)^2", ["x^2 + 9", "x^2 + 9", "x^2 + 6x + 9", "x^2 + 9"], "missing-cross-term");
  const now = () => S.getWarmup(w.id, T);

  it("hides the groups, and every student's result, until the reveal", () => {
    const b = S.boardOf(now(), T);
    expect(b).toMatchObject({ phase: "answer", joined: 4, answered: 4, first: null, second: null, closeups: {} });
    expect(S.studentView(now(), kid(0)).result).toBeNull();
    S.answer(now(), kid(2), { round: 1, attempt: "x^2 + 6x + 9" }); // may change it until then
  });

  it("reveals counts, never names, and closes the round", () => {
    S.advance(w.id, T, "answer", "next");
    const b = S.boardOf(now(), T);
    expect(b.first!.map((g) => [g.key, g.count])).toEqual([["correct", 1], ["missing-cross-term", 3]]);
    expect(b.closeups["missing-cross-term"].scene?.kind).toBe("area-model");
    expect(JSON.stringify(b)).not.toContain("Kid ");
    expect(() => S.answer(now(), kid(0), { round: 1, attempt: "x^2 + 6x + 9" })).toThrow(/moved on/);
    expect(S.studentView(now(), kid(0)).result?.kind).toBe("mistake");
  });

  it("a double click does not skip a phase", () => {
    S.advance(w.id, T, "reveal", "next");
    S.advance(w.id, T, "reveal", "next");
    expect(now().phase).toBe("retry");
  });

  it("retries on a different problem where the same mistake can show", () => {
    expect(now().retryProblem).not.toBe(w.problem);
    expect(possibleMistakes(now().retryProblem).map((m) => m.id)).toContain("missing-cross-term");
    const right = M.closeup(now().retryProblem, "").worked.at(-1)!.latex.replace("= ", "").replace(/[{}]/g, "");
    const slip = possibleMistakes(now().retryProblem).find((m) => m.id === "missing-cross-term")!.answer;
    S.answer(now(), kid(0), { round: 2, attempt: right });
    S.answer(now(), kid(1), { round: 2, attempt: slip });
    expect(S.studentView(now(), kid(0)).result?.kind).toBe("correct");
    expect(() => S.answer(now(), kid(1), { round: 2, attempt: right })).toThrow(/already/);
  });

  it("ends with what changed and what to do next", () => {
    S.advance(w.id, T, "retry", "next");
    const b = S.boardOf(now(), T);
    expect(b.code).toBeNull();
    expect(b.changes).toEqual([{ key: "missing-cross-term", title: "Missing the cross term", before: 3, triedAgain: 2, still: 1, fixed: 1 }]);
    expect(b.next).toMatchObject({ reason: "still-there", mistake: "missing-cross-term", skill: "expand-square" });
    expect(b.next!.why).toContain("1 student still");
    expect([w.problem, now().retryProblem]).not.toContain(b.next!.problem);
    expect(S.byCode(w.code!)).toBeNull();
    expect(S.studentView(S.byIdForStudent(w.id, kid(0))!, kid(0)).phase).toBe("done");
  });

  it("the teacher's report has nicknames; another teacher cannot reach any of it", () => {
    expect(S.reportOf(now(), T).students.map((s) => s.nickname)).toContain("Kid 1");
    expect(JSON.stringify(S.reportOf(now(), T))).not.toContain(S.studentKey(kid(1), w.id));
    for (const f of [() => S.getWarmup(w.id, OTHER), () => S.getClass(c.id, OTHER), () => S.advance(w.id, OTHER, "done", "next"), () => S.deleteWarmup(w.id, OTHER), () => S.deleteClass(c.id, OTHER), () => S.updateClass(c.id, OTHER, { name: "x" }), () => S.createWarmup(OTHER, { classId: c.id, problem: "Expand (x + 1)^2" })]) expect(f).toThrow(/not found/);
    expect(S.byIdForStudent(w.id, kid(99))).toBeNull();
  });
});

describe("privacy", () => {
  it("a student's key is different in every warm-up", () => {
    expect(S.studentKey(kid(1), "w_1")).not.toBe(S.studentKey(kid(1), "w_2"));
  });

  it("deletes nicknames and answers after 30 days and keeps the counts", () => {
    const { w } = start("Expand (x + 4)^2", ["x^2 + 16", "x^2 + 8x + 16"]);
    S.advance(w.id, T, "answer", "finish");
    getDb().prepare("UPDATE warmups SET created_at = ? WHERE id = ?").run(new Date(Date.now() - 31 * 86_400_000).toISOString(), w.id);
    expect(S.purge()).toBe(1);
    const r = S.reportOf(S.getWarmup(w.id, T), T);
    expect(r.students).toEqual([]);
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM warmup_answers WHERE warmup_id = ?").get(w.id)!.n).toBe(0);
    expect(r.warmup.summary.first.map((g) => g.count)).toEqual([1, 1]);
    expect(S.boardOf(S.getWarmup(w.id, T), T).joined).toBe(2);
  });

  it("a student deleting their data removes their answers from a teacher's warm-up", () => {
    const { w } = start("Expand (x + 5)^2", ["x^2 + 25", "x^2 + 25"]);
    S.deleteAllClassData([kid(0)]);
    expect(S.studentsOf(w.id).map((s) => s.nickname)).toEqual(["Kid 1"]);
  });
});

describe("rules", () => {
  it("refuses a problem Slate can't check, and answers without joining", () => {
    const c = S.createClass(T[0], T, { name: "8B" });
    expect(() => S.createWarmup(T, { classId: c.id, problem: "Integrate x^2" })).toThrow(/integration/);
    const w = S.createWarmup(T, { classId: c.id, problem: "Solve 2x + 3 = 11" });
    expect(() => S.answer(w, kid(1), { round: 1, attempt: "x = 4" })).toThrow(/Join/);
    expect(w.code).toMatch(/^[2-9A-HJKMNP-Z]{6}$/);
    expect(S.byCode(w.code!.slice(0, 3).toLowerCase() + " " + w.code!.slice(3))?.id).toBe(w.id);
  });

  it("starting another warm-up ends the last one", () => {
    const { c, w } = start("Expand (x + 6)^2", ["x^2 + 36"]);
    S.createWarmup(T, { classId: c.id, problem: "Expand (x + 7)^2" });
    expect(S.getWarmup(w.id, T)).toMatchObject({ phase: "done", code: null });
  });
});

describe("what comes next", () => {
  const past = (skill: any, first: [string, number][], second: [string, number][] = []): any => {
    const g = (xs: [string, number][]) => xs.map(([key, count]) => ({ kind: ["correct", "other"].includes(key) ? key : "mistake", key, title: key, count, examples: [] }));
    return { problem: "p", retryProblem: "r", skill, summary: { students: 20, first: g(first), second: g(second), changes: [] } };
  };
  it("starts with the class's topic, then follows the evidence", () => {
    expect(M.suggestNext("fractions", [], 1).reason).toBe("start");
    expect(M.suggestNext("fractions", [past("linear-equation", [["correct", 5], ["one-side-only", 15]], [["correct", 16], ["one-side-only", 4]])], 1)).toMatchObject({ reason: "still-there", mistake: "one-side-only", skill: "linear-equation" });
    const fixed = past("linear-equation", [["correct", 6], ["one-side-only", 14]], [["correct", 20]]);
    expect(M.suggestNext("fractions", [fixed], 1)).toMatchObject({ reason: "does-it-hold", skill: "linear-equation", mistake: "one-side-only" });
    expect(M.suggestNext("fractions", [fixed], 1).why).toContain("from 30% to 100%");
    const good = past("linear-equation", [["correct", 19], ["other", 1]]);
    expect(M.suggestNext("fractions", [good], 1)).toMatchObject({ reason: "step-up", skill: "expand-product" });
    expect(M.suggestNext("fractions", [good, good, past("fractions", [["correct", 10], ["tops-and-bottoms", 10]])], 1)).toMatchObject({ reason: "comes-back", mistake: "tops-and-bottoms", skill: "fractions" });
    expect(M.suggestNext("fractions", [past("factor-quadratic", [["correct", 20]])], 1).skill).toBe("factor-quadratic"); // not into calculus
  });
});

describe("what the board asks", () => {
  it("never asks a class to check a rounded number", () => {
    expect(M.closeup("Solve 5x + 3 = 2x + 12", "7x = 9").ask).toContain("x = \\frac{9}{7}");
    expect(M.closeup("Solve 2(x + 3) = 16", "x = 6.5").ask).toContain("x = 6.5");
  });
  it("names sign slips when two brackets are multiplied", () => {
    expect(M.outcomeOf("Expand (x - 4)(x + 7)", "x^2 + 3x + 28").key).toBe("brackets-last-sign");
    expect(M.outcomeOf("Expand (x - 4)(x + 7)", "x^2 - 3x - 28").key).toBe("brackets-middle-sign");
    expect(M.closeup("Expand (x - 4)(x + 7)", "x^2 + 3x + 28").summary).toContain("(-4) \\cdot (7) = -28");
  });
});

describe("the sample class", () => {
  it.each(SKILL_IDS)("%s: a believable spread, and most of it fixed by the retry", (skill) => {
    const p = M.pickProblem(skill, 5);
    const m = possibleMistakes(p)[0];
    const s = M.summarise(sampleClass(p, M.pickProblem(skill, 6, { mistake: m.id, avoid: [p] })));
    expect(M.answered(s.first)).toBe(28);
    expect(s.first.some((g) => g.kind === "mistake"), p).toBe(true);
    expect(M.correctIn(s.second)).toBeGreaterThan(M.correctIn(s.first));
    expect(s.first.some((g) => g.kind === "review" || g.kind === "other"), p + JSON.stringify(s.first)).toBe(false);
  });
});
