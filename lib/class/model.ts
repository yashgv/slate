/**
 * The classroom warm-up, as pure functions: what one answer amounts to, how a
 * class's answers group, what changed after the retry, and what to do next
 * time. The server, the board and the landing-page demo all call these, so
 * the demo behaves exactly like the real thing.
 *
 * Nothing here ever carries a student's name: groups are counts and maths.
 */
import { diagnose, possibleMistakes } from "@/lib/trace/engine";
import { evaluate, freeVars, newEnv } from "@/lib/math/evaluate";
import { Ambiguous, readExpression } from "@/lib/trace/input";
import { isSkill, makeProblem, SKILL_IDS, type SkillId } from "@/lib/trace/problems";
import { SKILLS } from "@/lib/trace/skills";
import { qLatex, tidyValue } from "@/lib/trace/rational";
import type { Diagnosis, TraceScene } from "@/lib/trace/schema";

export const PHASES = ["answer", "reveal", "retry", "done"] as const;
export type Phase = (typeof PHASES)[number];
export const NEXT_PHASE: Record<Phase, Phase | null> = { answer: "reveal", reveal: "retry", retry: "done", done: null };

/** What a blank "I'm not sure" is stored as. */
export const UNSURE = "";

export type Kind = "correct" | "mistake" | "other" | "unfinished" | "unsure" | "review";
export type Outcome = {
  kind: Kind;
  /** The mistake's id, or the kind itself. What answers are grouped by. */
  key: string;
  title: string;
  /** The line that matters, as maths: the first wrong step, or the last one. Null when it shouldn't be shown. */
  latex: string | null;
};

const TITLES: Record<Exclude<Kind, "mistake">, string> = {
  correct: "Correct", other: "Another mistake", unfinished: "Right so far, not finished", unsure: "Not sure yet", review: "Needs your review",
};
const ORDER: Kind[] = ["correct", "mistake", "other", "unfinished", "unsure", "review"];

const trace = (problem: string, attempt: string) => diagnose({ problem, attempt, confusing: "", note: "" }, { seed: 1 });

/** Letters the problem itself uses. Anything else a student types is not shown on the board. */
function lettersOf(problem: string): Set<string> {
  const d = trace(problem, "");
  const out = new Set<string>(["e", "pi"]);
  if (d.task) out.add(d.task.variable);
  for (const m of problem.replace(/[A-Za-z]{2,}/g, " ").matchAll(/[A-Za-z]/g)) out.add(m[0]);
  return out;
}

/** Only maths in the problem's own letters may be projected: a class will try to spell things. */
export function safeForBoard(problem: string, raw: string): boolean {
  const ok = lettersOf(problem);
  return raw.split("=").every((side) => {
    if (!side.trim()) return false;
    try {
      return [...freeVars(readExpression(side.replace(/÷/g, "/")))].every((v) => ok.has(v));
    } catch (e) {
      return e instanceof Ambiguous ? false : /^[\s\d+\-−×÷*/().]+$/.test(side);
    }
  });
}

export function outcomeOf(problem: string, attempt: string): Outcome {
  if (!attempt.trim()) return { kind: "unsure", key: "unsure", title: TITLES.unsure, latex: null };
  const d = trace(problem, attempt);
  const line = d.firstError !== null ? d.steps[d.firstError] : [...d.steps].reverse().find((s) => s.verdict === "correct") ?? null;
  const latex = line?.latex && line.latex.length <= 160 && safeForBoard(problem, line.raw) ? line.latex : null;
  if (d.status === "correct") return { kind: "correct", key: "correct", title: TITLES.correct, latex };
  // Letters from nowhere ("dunno" reads as d u n n o): a person should look, not a checker.
  const strange = d.status === "error" && !d.misconception && line !== null && !safeForBoard(problem, line.raw);
  if (d.status === "error" && !strange) {
    return d.misconception
      ? { kind: "mistake", key: d.misconception.id, title: d.misconception.title, latex }
      : { kind: "other", key: "other", title: TITLES.other, latex };
  }
  if (d.status === "incomplete") return { kind: "unfinished", key: "unfinished", title: TITLES.unfinished, latex };
  return { kind: "review", key: "review", title: TITLES.review, latex: null };
}

export type Group = {
  kind: Kind;
  key: string;
  title: string;
  count: number;
  /** What was written, most common first, at most three. */
  examples: { latex: string; count: number }[];
};

export function groupOutcomes(outcomes: Outcome[]): Group[] {
  const groups = new Map<string, Group>();
  for (const o of outcomes) {
    const g = groups.get(o.key) ?? { kind: o.kind, key: o.key, title: o.title, count: 0, examples: [] };
    g.count++;
    if (o.latex) {
      const seen = g.examples.find((x) => x.latex === o.latex);
      if (seen) seen.count++;
      else g.examples.push({ latex: o.latex, count: 1 });
    }
    groups.set(o.key, g);
  }
  return [...groups.values()]
    .map((g) => ({ ...g, examples: g.examples.sort((a, b) => b.count - a.count).slice(0, 3) }))
    .sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || b.count - a.count || a.key.localeCompare(b.key));
}

/** One student's outcomes, without the student. */
export type Pair = { first: Outcome | null; second: Outcome | null };

export type Summary = {
  students: number;
  first: Group[];
  second: Group[];
  /** For each mistake in the first round: how many still made it, among those who tried again. */
  changes: { key: string; title: string; before: number; triedAgain: number; still: number; fixed: number }[];
};

export function summarise(pairs: Pair[]): Summary {
  const first = groupOutcomes(pairs.flatMap((p) => (p.first ? [p.first] : [])));
  const second = groupOutcomes(pairs.flatMap((p) => (p.second ? [p.second] : [])));
  return {
    students: pairs.length, first, second,
    changes: first.filter((g) => g.kind === "mistake").map((g) => {
      const again = pairs.filter((p) => p.first?.key === g.key && p.second);
      return {
        key: g.key, title: g.title, before: g.count, triedAgain: again.length,
        still: again.filter((p) => p.second!.key === g.key).length,
        fixed: again.filter((p) => p.second!.kind === "correct").length,
      };
    }),
  };
}

export const answered = (groups: Group[]) => groups.reduce((n, g) => n + g.count, 0);
export const correctIn = (groups: Group[]) => groups.find((g) => g.kind === "correct")?.count ?? 0;

// ---------------------------------------------------------------------------
// The mistake, up close: what the board shows when a group is opened
// ---------------------------------------------------------------------------

export type Closeup = {
  title: string;
  wrongLatex: string | null;
  answerLatex: string | null;
  summary: string | null;
  scene: TraceScene | null;
  worked: Diagnosis["worked"];
  /** Something to ask the room before explaining. */
  ask: string;
};

export function closeup(problem: string, attempt: string): Closeup {
  const d = trace(problem, attempt);
  const o = outcomeOf(problem, attempt);
  const shown = o.latex;
  return {
    title: o.title, wrongLatex: d.status === "error" ? shown : null, answerLatex: d.expected?.latex ?? null,
    summary: d.misconception?.summary ?? null,
    // A scene draws the student's own expression, so it follows the same rule as showing it.
    scene: d.status === "error" && !shown ? trace(problem, "").scene : d.scene,
    worked: d.worked, ask: question(d, shown),
  };
}

/** A question that lets the class find the mistake themselves, with numbers they can check in their heads. */
function question(d: Diagnosis, shown: string | null): string {
  if (d.status === "correct" || d.status === "no-attempt") return "Who can explain why this works, not just how?";
  const wrong = d.firstError !== null ? d.steps[d.firstError] : null;
  if (!wrong || !shown || !d.task) return "What is right about this? Where does it stop working?";
  const v = d.task.variable;
  if (d.task.kind === "solve" && d.scene?.kind === "balance" && d.scene.student !== null) {
    const x = tidyValue(d.scene.student);
    return `Put $${v} = ${typeof x === "number" ? x : qLatex(x)}$ back into $${d.task.latex}$. Do both sides match?`;
  }
  if (d.task.kind === "fraction") return `Without working it out: is $${shown}$ a sensible size for the answer? How can you tell?`;
  if (d.task.kind === "expand" || d.task.kind === "simplify" || d.task.kind === "factor") {
    try {
      const w = readExpression(wrong.raw);
      const right = readExpression(d.expected!.plain);
      for (const x of [1, 2, 3]) {
        const at = (n: typeof w) => evaluate(n, newEnv({ [v]: x }));
        if (Math.abs(at(w) - at(right)) > 1e-9) return `Try $${v} = ${x}$ in $${d.task.latex}$ and in $${shown}$. Do you get the same number?`;
      }
    } catch {
      /* other letters, or no value: the general question will do */
    }
  }
  if (d.task.kind === "differentiate") return `Which rule does $${d.task.latex}$ need, and which part of it is missing here?`;
  return "What is right about this? Where does it stop working?";
}

// ---------------------------------------------------------------------------
// Choosing problems
// ---------------------------------------------------------------------------

const same = (a: string, b: string) => a.replace(/\s+/g, "") === b.replace(/\s+/g, "");

/** A problem on `skill`; with `mistake`, one where that mistake would show itself. */
export function pickProblem(skill: SkillId, seed: number, opts: { mistake?: string; avoid?: string[] } = {}): string {
  let fallback: string | null = null;
  for (let i = 0; i < 40; i++) {
    const p = makeProblem(skill, seed + i * 7919);
    if (opts.avoid?.some((a) => same(a, p))) continue;
    fallback ??= p;
    if (!opts.mistake || possibleMistakes(p).some((m) => m.id === opts.mistake)) return p;
  }
  return fallback ?? makeProblem(skill, seed);
}

/** The skill of a problem a teacher typed, or null when Slate can't check it. */
export function skillOf(problem: string): SkillId | null {
  const d = trace(problem, "");
  return d.status === "no-attempt" && isSkill(d.objective?.id) ? d.objective.id : null;
}

/** Can this be a warm-up? If not, the reason, in words for a teacher. */
export function checkProblem(problem: string): { ok: true; skill: SkillId; latex: string } | { ok: false; reason: string } {
  if (!problem.trim()) return { ok: false, reason: "Type a problem, such as “Solve 3x + 4 = 19”." };
  const d = trace(problem, "");
  const skill = skillOf(problem);
  if (skill) return { ok: true, skill, latex: d.headline };
  return { ok: false, reason: d.clarification?.question ?? d.evidence[0] ?? "Slate can't check this kind of problem yet." };
}

/** What a finished warm-up leaves behind for planning the next one. */
export type Past = { problem: string; retryProblem: string; skill: SkillId; summary: Summary };
export type Suggestion = { problem: string; skill: SkillId; mistake: string | null; why: string; reason: "still-there" | "comes-back" | "step-up" | "does-it-hold" | "more-practice" | "start" };

const people = (n: number) => (n === 1 ? "1 student" : n + " students");

/**
 * The next warm-up, from what the class did. `past` is newest first. In order:
 * a mistake still there after the last retry; one from an earlier warm-up that
 * is worth checking has gone; then the next topic if the last went well, or
 * the same one if it didn't. The reason always cites the numbers it rests on.
 */
export function suggestNext(topic: SkillId, past: Past[], seed: number): Suggestion {
  const avoid = past.slice(0, 10).flatMap((p) => [p.problem, p.retryProblem]);
  const make = (skill: SkillId, reason: Suggestion["reason"], why: string, mistake?: string): Suggestion => ({
    problem: pickProblem(skill, seed, { mistake, avoid }), skill, mistake: mistake ?? null, why, reason,
  });
  const last = past[0];
  if (!last || !answered(last.summary.first)) return make(topic, "start", SKILLS[topic].title + ": a first look at what your class already knows.");

  const percent = (gs: Group[]) => Math.round((correctIn(gs) / answered(gs)) * 100) + "%";
  const lastRound = answered(last.summary.second) ? last.summary.second : last.summary.first;
  const retried = lastRound === last.summary.second;
  const worst = lastRound.filter((g) => g.kind === "mistake").sort((a, b) => b.count - a.count)[0];
  if (worst && worst.count >= Math.max(1, Math.ceil(answered(lastRound) * 0.08))) {
    return make(last.skill, "still-there", people(worst.count) + (retried ? " still made this mistake after the retry: " : " made this mistake last time: ") + "“" + worst.title + "”.", worst.key);
  }
  // Right straight after talking about it isn't the same as learnt: ask again cold before moving on.
  const cold = last.summary.first;
  if (retried && correctIn(cold) / answered(cold) < 0.8 && correctIn(lastRound) / answered(lastRound) >= 0.8) {
    const slip = cold.filter((g) => g.kind === "mistake").sort((a, b) => b.count - a.count)[0];
    return make(last.skill, "does-it-hold", "Talking about it took the class from " + percent(cold) + " to " + percent(lastRound) + ". See if it still holds.", slip?.key);
  }
  // Two to six warm-ups back, big then, not seen since: worth one quick check before it fades.
  const recent = new Set(past.slice(0, 2).flatMap((p) => [...p.summary.first, ...p.summary.second]).map((g) => g.key));
  for (const p of past.slice(2, 7)) {
    const old = p.summary.first.filter((g) => g.kind === "mistake" && !recent.has(g.key) && g.count >= 3).sort((a, b) => b.count - a.count)[0];
    if (old) return make(p.skill, "comes-back", people(old.count) + " made this mistake a few warm-ups ago: “" + old.title + "”. A quick check that it stuck.", old.key);
  }
  const share = correctIn(lastRound) / answered(lastRound);
  const pct = percent(lastRound);
  if (share >= 0.8) {
    const next = SKILL_IDS[SKILL_IDS.indexOf(last.skill) + 1];
    // Never jump from algebra into calculus on our own.
    if (next && SKILLS[next].area === SKILLS[last.skill].area) return make(next, "step-up", pct + " got the last one right. Ready for " + SKILLS[next].title.toLowerCase() + ".");
    return make(last.skill, "more-practice", pct + " got the last one right. One more to keep it fresh.");
  }
  return make(last.skill, "more-practice", "Only " + pct + " got the last one right, for different reasons. Another go at the same topic.");
}

/** Mistakes that turned up in more than one warm-up, most frequent first. */
export function recurring(past: Past[]): { key: string; title: string; warmups: number; students: number }[] {
  const seen = new Map<string, { key: string; title: string; warmups: number; students: number }>();
  for (const p of past) {
    for (const g of p.summary.first.filter((x) => x.kind === "mistake")) {
      const r = seen.get(g.key) ?? { key: g.key, title: g.title, warmups: 0, students: 0 };
      r.warmups++;
      r.students += g.count;
      seen.set(g.key, r);
    }
  }
  return [...seen.values()].filter((r) => r.warmups > 1).sort((a, b) => b.warmups - a.warmups || b.students - a.students).slice(0, 5);
}

/** What the board needs to draw itself, from the server or from the demo. */
export type BoardState = {
  phase: Phase;
  problem: string;
  latex: string;
  retryProblem: string;
  retryLatex: string;
  code: string | null;
  joined: number;
  /** Answers in for the round now running (or the last one that ran). */
  answered: number;
  /** Hidden until the reveal, so nobody follows the crowd. */
  first: Group[] | null;
  second: Group[] | null;
  changes: Summary["changes"];
  closeups: Record<string, Closeup>;
  next: Suggestion | null;
};
