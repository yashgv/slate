/**
 * A pretend class, for the demo and for teachers trying a problem out. The
 * answers are made up; the grouping, the pictures and the suggestion are the
 * real code. Always labelled as a sample in the interface.
 */
import { rng } from "@/lib/math/evaluate";
import { diagnose, possibleMistakes } from "@/lib/trace/engine";
import { outcomeOf, UNSURE, type Pair } from "./model";

export type SampleStudent = Pair & { firstAttempt: string; secondAttempt: string; /** 0 to 1: when in the round they answer. */ at: number };

export function sampleClass(problem: string, retryProblem: string, size = 28, seed = 11): SampleStudent[] {
  const r = rng(seed);
  const answer = (p: string) => diagnose({ problem: p, attempt: "", confusing: "", note: "" }, { seed: 1 }).expected?.plain ?? UNSURE;
  const wrong = possibleMistakes(problem);
  const wrongAgain = possibleMistakes(retryProblem);
  const right = answer(problem);
  const rightAgain = answer(retryProblem);
  const shares = [0.43, 0.14, 0.08];
  return Array.from({ length: size }, (_, i) => {
    const spot = i / size;
    let mistake: { id: string; answer: string } | null = null;
    let acc = 0;
    for (let k = 0; k < Math.min(shares.length, wrong.length); k++) {
      if (spot >= acc && spot < acc + shares[k]) mistake = wrong[k];
      acc += shares[k];
    }
    const unsure = !mistake && spot > 0.96;
    const firstAttempt = mistake ? mistake.answer : unsure ? UNSURE : right;
    // Most fix it; about one in five of those who slipped slip again.
    const again = mistake ? wrongAgain.find((m) => m.id === mistake.id) : undefined;
    const secondAttempt = again && i % 5 === 1 ? again.answer : rightAgain;
    return { firstAttempt, secondAttempt, first: outcomeOf(problem, firstAttempt), second: outcomeOf(retryProblem, secondAttempt), at: r() };
  }).sort((a, b) => a.at - b.at);
}
