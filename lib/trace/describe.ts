/**
 * Words for a trace that has to stand on its own: a page title, a search
 * description, a share card. Built from the verified diagnosis only.
 */
import type { Diagnosis } from "./schema";

/** LaTeX as readable text: x^{2} -> x², \frac{a}{b} -> (a)/(b), \sin -> sin. */
export function plainMath(latex: string): string {
  return latex
    .replace(/\\text\{([^}]*)\}/g, "$1")
    .replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, "($1)/($2)")
    .replace(/\^\{2\}|\^2/g, "²")
    .replace(/\^\{3\}|\^3/g, "³")
    .replace(/\\left|\\right|\\[,;!]|\\quad/g, "")
    .replace(/\\cdot/g, "·")
    .replace(/\\(sin|cos|tan|ln|log|exp|sqrt)/g, "$1")
    .replace(/\\to/g, "→")
    .replace(/\^\{([^{}]*)\}/g, "^$1")
    .replace(/[{}\\]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function describe(d: Omit<Diagnosis, "practice">) {
  const problem = plainMath(d.headline);
  const topic = d.objective?.title ?? "Maths";
  const title = d.misconception ? d.misconception.title + ": " + problem : problem + " · " + topic;
  const answer = d.expected ? " The answer: " + plainMath(d.expected.latex) + "." : "";
  const description =
    (d.misconception ? d.misconception.summary.replace(/\$([^$]*)\$/g, (_m, t) => plainMath(t)) + " " : "") +
    "A worked, checked explanation of " + problem + " with an interactive picture and a problem to try." + answer;
  return { title, description: description.slice(0, 300), problem, topic };
}
