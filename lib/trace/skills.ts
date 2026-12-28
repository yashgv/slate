/**
 * The skill map and what a learner has demonstrated.
 *
 * Small on purpose: the skills Trace can check, their prerequisites, and a
 * status computed only from recorded, independent work:
 *
 *   not-assessed   nothing independent recorded yet
 *   practising     attempted, but the latest independent try was wrong
 *   once           solved one problem independently
 *   demonstrated   solved two or more different problems, the latest correctly
 *
 * No score, no streak. One correct answer is "once", never "mastered".
 * Recommendations cite the records they come from.
 */
import { OBJECTIVES } from "./misconceptions";

export const SKILLS: Record<string, { title: string; prerequisites: string[]; area: "algebra" | "calculus" }> = {
  fractions: { title: OBJECTIVES.fractions, prerequisites: [], area: "algebra" },
  substitution: { title: OBJECTIVES.substitution, prerequisites: [], area: "algebra" },
  simplify: { title: OBJECTIVES.simplify, prerequisites: [], area: "algebra" },
  "linear-equation": { title: OBJECTIVES["linear-equation"], prerequisites: ["simplify"], area: "algebra" },
  "expand-product": { title: OBJECTIVES["expand-product"], prerequisites: [], area: "algebra" },
  "expand-square": { title: OBJECTIVES["expand-square"], prerequisites: ["expand-product"], area: "algebra" },
  "factor-quadratic": { title: OBJECTIVES["factor-quadratic"], prerequisites: ["expand-product"], area: "algebra" },
  "power-rule": { title: OBJECTIVES["power-rule"], prerequisites: [], area: "calculus" },
  derivative: { title: OBJECTIVES.derivative, prerequisites: ["power-rule"], area: "calculus" },
  "product-rule": { title: OBJECTIVES["product-rule"], prerequisites: ["power-rule"], area: "calculus" },
  "chain-rule": { title: OBJECTIVES["chain-rule"], prerequisites: ["power-rule", "substitution"], area: "calculus" },
};

export type Status = "not-assessed" | "practising" | "once" | "demonstrated";

/** One piece of independent evidence: the learner's own working, or a practice answer. */
export type Record_ = {
  skill: string;
  at: string;
  correct: boolean;
  /** The problem, so "different problems" can be counted. */
  problem: string;
  misconception: { id: string; title: string } | null;
  source: "working" | "practice";
  traceId: string;
};

export type SkillState = {
  skill: string;
  title: string;
  status: Status;
  attempts: number;
  solved: number;
  lastAt: string | null;
  /** The misconception seen most recently, if the latest attempt was wrong. */
  lastMistake: { id: string; title: string } | null;
  /** When it is worth looking at again (ISO), or null. Never a deadline. */
  reviewAfter: string | null;
  prerequisites: string[];
};

const DAY = 86_400_000;

export function skillStates(records: Record_[], now = Date.now()): SkillState[] {
  return Object.entries(SKILLS).map(([skill, s]) => {
    const rs = records.filter((r) => r.skill === skill).sort((a, b) => a.at.localeCompare(b.at));
    const last = rs[rs.length - 1] ?? null;
    const solvedProblems = new Set(rs.filter((r) => r.correct).map((r) => r.problem));
    let status: Status = "not-assessed";
    if (rs.length) {
      if (!last!.correct) status = "practising";
      else status = solvedProblems.size >= 2 ? "demonstrated" : "once";
    }
    // Review gently: a wrong latest attempt is worth revisiting soon; a success, later.
    let reviewAfter: string | null = null;
    if (last) {
      const wait = !last.correct ? 0 : status === "once" ? 1 : solvedProblems.size >= 3 ? 7 : 3;
      reviewAfter = new Date(Date.parse(last.at) + wait * DAY).toISOString();
    }
    return {
      skill, title: s.title, status, attempts: rs.length, solved: solvedProblems.size, lastAt: last?.at ?? null,
      lastMistake: last && !last.correct ? last.misconception : null, reviewAfter, prerequisites: s.prerequisites,
    };
  }).map((st) => ({ ...st, reviewAfter: st.reviewAfter && Date.parse(st.reviewAfter) > now + 30 * DAY ? null : st.reviewAfter }));
}

export type Recommendation = {
  skill: string;
  title: string;
  /** Why this, from the records. */
  why: string;
  action: "practice" | "prerequisite" | "confirm" | "review";
  /** The trace to open (its practice panel), when there is one. */
  traceId: string | null;
};

/** At most three suggestions, each grounded in what was recorded. Dismissable in the UI. */
export function recommend(records: Record_[], now = Date.now()): Recommendation[] {
  const states = skillStates(records, now);
  const byId = Object.fromEntries(states.map((s) => [s.skill, s]));
  const out: Recommendation[] = [];
  for (const s of states) {
    const rs = records.filter((r) => r.skill === s.skill).sort((a, b) => b.at.localeCompare(a.at));
    const recent = rs.slice(0, 3);
    const lastTrace = rs[0]?.traceId ?? null;
    const repeat = recent.filter((r) => !r.correct && r.misconception).map((r) => r.misconception!);
    const sameMistake = repeat.length >= 2 && repeat.every((m) => m.id === repeat[0].id) ? repeat[0] : null;
    if (sameMistake) {
      out.push({
        skill: s.skill, title: s.title, action: "practice", traceId: lastTrace,
        why: "“" + sameMistake.title + "” came up in " + repeat.length + " of your last " + recent.length + " attempts at " + s.title.toLowerCase() + ". One short problem focused on it, before anything harder.",
      });
      continue;
    }
    if (s.status === "practising") {
      const weakPrereq = s.prerequisites.map((p) => byId[p]).find((p) => p && p.status !== "demonstrated" && p.status !== "once");
      if (weakPrereq && rs.filter((r) => !r.correct).length >= 2) {
        out.push({
          skill: weakPrereq.skill, title: weakPrereq.title, action: "prerequisite", traceId: null,
          why: s.title + " builds on " + weakPrereq.title.toLowerCase() + ", which you haven't solved on your own here yet. It may be worth a quick one first.",
        });
      } else {
        out.push({ skill: s.skill, title: s.title, action: "practice", traceId: lastTrace, why: "Your last attempt at " + s.title.toLowerCase() + " wasn't right yet. Try a fresh one now that you've seen why." });
      }
    } else if (s.status === "once" && s.reviewAfter && Date.parse(s.reviewAfter) <= now) {
      out.push({ skill: s.skill, title: s.title, action: "confirm", traceId: lastTrace, why: "You've solved one " + s.title.toLowerCase() + " problem on your own. A second, different one shows it wasn't luck." });
    } else if (s.status === "demonstrated" && s.reviewAfter && Date.parse(s.reviewAfter) <= now) {
      out.push({ skill: s.skill, title: s.title, action: "review", traceId: lastTrace, why: "It's been a few days since you last did " + s.title.toLowerCase() + ". A quick one keeps it fresh." });
    }
  }
  const rank = { practice: 0, prerequisite: 1, confirm: 2, review: 3 };
  return out.sort((a, b) => rank[a.action] - rank[b.action]).slice(0, 3);
}
