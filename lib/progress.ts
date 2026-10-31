/**
 * Progress across every experience, from the practice ledger (lib/library.ts),
 * on the same ladder as Trace's skills (lib/trace/skills.ts):
 *
 *   practising     attempted, but not yet solved independently
 *   solved once    one independent correct answer
 *   secure         independent correct answers on two or more different items
 *
 * Independent means first try, no hints, answer not revealed. Watching,
 * re-trying after feedback, or being told the answer never moves a concept up
 * the ladder. No scores, no streaks: the evidence is listed with the state.
 */
import type { Attempt } from "./library";

export type ConceptState = "practising" | "solved-once" | "secure";

export type ConceptProgress = {
  concept: string;
  domain: string;
  state: ConceptState;
  attempts: number;
  independentCorrect: number;
  /** Distinct items solved independently. */
  items: number;
  lastAt: string;
  /** The attempts this state rests on, newest first (at most 5). */
  evidence: Pick<Attempt, "id" | "at" | "kind" | "correct" | "independent" | "source">[];
};

export const STATE_LABEL: Record<ConceptState, string> = {
  practising: "Practising",
  "solved-once": "Solved once on your own",
  secure: "Solved on different problems",
};

export function conceptProgress(attempts: Attempt[]): ConceptProgress[] {
  const by = new Map<string, Attempt[]>();
  for (const a of attempts) {
    if (!a.concept) continue;
    const key = a.domain + "|" + a.concept;
    by.set(key, [...(by.get(key) ?? []), a]);
  }
  const out: ConceptProgress[] = [];
  for (const list of by.values()) {
    const sorted = [...list].sort((a, b) => b.at.localeCompare(a.at));
    const wins = sorted.filter((a) => a.correct && a.independent);
    const items = new Set(wins.map((a) => a.itemId)).size;
    out.push({
      concept: sorted[0].concept,
      domain: sorted[0].domain,
      state: items >= 2 ? "secure" : items === 1 ? "solved-once" : "practising",
      attempts: sorted.length,
      independentCorrect: wins.length,
      items,
      lastAt: sorted[0].at,
      evidence: sorted.slice(0, 5).map(({ id, at, kind, correct, independent, source }) => ({ id, at, kind, correct, independent, source })),
    });
  }
  return out.sort((a, b) => b.lastAt.localeCompare(a.lastAt));
}
