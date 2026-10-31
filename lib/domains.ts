/**
 * Domains: what Slate can explain, how, and how far it can check what it says.
 *
 * Each domain lists the approaches it can use, the verification that exists
 * for it (deterministic, never a model), and the topics with a working lab or
 * template. Explore uses classify() to read a request without a model call:
 * which domain, which concept, which teaching approach, and whether Trace can
 * check it. The planner prompts receive the result (lib/prompts.ts), so a
 * question about sorting is storyboarded as an algorithm, not as an equation.
 *
 * "planned" topics are honest scope notes: shown as not yet supported.
 */
import { LABS } from "./labs";

export const DOMAIN_IDS = ["mathematics", "computer-science", "ai", "physics", "data", "general"] as const;
export type DomainId = (typeof DOMAIN_IDS)[number];

export const APPROACHES = [
  "animation",
  "interactive",
  "derivation",
  "algorithm",
  "simulation",
  "diagram",
  "chart",
  "explanation",
] as const;
export type Approach = (typeof APPROACHES)[number];

export const APPROACH_LABEL: Record<Approach, string> = {
  animation: "Manim animation",
  interactive: "Interactive visualisation",
  derivation: "Step-by-step derivation",
  algorithm: "Algorithm execution",
  simulation: "Simulation",
  diagram: "Diagram",
  chart: "Graph or chart",
  explanation: "Structured explanation",
};

export type Verification = "exact" | "sampled" | "execution" | "none";

export type Domain = {
  id: DomainId;
  name: string;
  /** The kinds of verification that exist for this domain today. */
  verification: Verification[];
  /** Topics that work end to end: a lab, a template, or Trace checks. */
  supported: string[];
  /** Topics the architecture is ready for but which are not built: said plainly in the UI. */
  planned: string[];
};

export const DOMAINS: Record<DomainId, Domain> = {
  mathematics: {
    id: "mathematics",
    name: "Mathematics",
    verification: ["exact", "sampled"],
    supported: ["algebra", "derivatives", "limits", "integration (Riemann sums)", "linear transformations", "functions and graphs"],
    planned: ["probability", "statistics", "differential equations", "number theory", "geometry proofs"],
  },
  "computer-science": {
    id: "computer-science",
    name: "Computer science",
    verification: ["execution"],
    supported: ["sorting algorithms", "graph search (BFS, DFS)"],
    planned: ["trees", "dynamic programming", "recursion", "hashing", "networking", "distributed systems", "database indexing", "cryptography"],
  },
  ai: {
    id: "ai",
    name: "AI and machine learning",
    verification: ["execution"],
    supported: ["gradient descent", "learning rate", "local minima"],
    planned: ["neural networks", "backpropagation", "attention", "embeddings", "reinforcement learning"],
  },
  physics: {
    id: "physics",
    name: "Physics and engineering",
    verification: ["sampled"],
    supported: ["projectile motion"],
    planned: ["forces", "waves", "circuits", "thermodynamics", "control systems"],
  },
  data: {
    id: "data",
    name: "Data and business",
    verification: [],
    supported: [],
    planned: ["distributions", "forecasting", "data pipelines", "process optimisation"],
  },
  general: {
    id: "general",
    name: "Anything else",
    verification: [],
    supported: [],
    planned: [],
  },
};

type Rule = { domain: DomainId; concept: string; approach: Approach; lab?: string; words: RegExp };

/**
 * Keyword rules, most specific first. Cheap, deterministic and explainable:
 * the UI shows which words matched. Anything unmatched is "general" and the
 * model plans it as a structured explanation with an animation where it helps.
 */
const RULES: Rule[] = [
  { domain: "ai", concept: "gradient descent", approach: "interactive", lab: "descent", words: /\b(gradient descent|learning rate|step size|sgd|optimi[sz](er|ation)|loss (function|curve|landscape))\b/i },
  { domain: "ai", concept: "local minima", approach: "interactive", lab: "descent-bumpy", words: /\b(local minim(a|um)|global minim(a|um)|saddle point)\b/i },
  { domain: "ai", concept: "neural networks", approach: "animation", words: /\b(neural net(work)?s?|backprop(agation)?|perceptron|activation function|transformer|attention|embedding|llm|deep learning|reinforcement learning)\b/i },
  { domain: "computer-science", concept: "sorting", approach: "algorithm", lab: "sorting", words: /\b(sort(ing)?|bubble sort|merge ?sort|quick ?sort|insertion sort|selection sort|heap ?sort)\b/i },
  { domain: "computer-science", concept: "graph search", approach: "algorithm", lab: "search", words: /\b(bfs|dfs|breadth[- ]first|depth[- ]first|graph (search|traversal)|shortest path|dijkstra|a\*)\b/i },
  { domain: "computer-science", concept: "algorithms", approach: "algorithm", words: /\b(algorithm|recursion|binary search|big[- ]o|complexity|data structure|linked list|hash ?(map|table)|binary tree|stack|queue|dynamic programming|memoi[sz]ation|compiler|operating system|tcp|http|dns|database|index(ing)?|cache|distributed|consensus|cryptograph\w*|encryption)\b/i },
  { domain: "physics", concept: "projectile motion", approach: "simulation", lab: "projectile", words: /\b(projectile|trajectory|launch angle|thrown|parabolic motion)\b/i },
  { domain: "physics", concept: "physics", approach: "simulation", words: /\b(force|velocity|acceleration|momentum|energy|wave|frequency|circuit|voltage|current|resistance|magnetic|electric|thermodynamics?|entropy|pendulum|oscillat\w*|friction|gravity|newton)\b/i },
  { domain: "data", concept: "statistics", approach: "chart", words: /\b(distribution|normal curve|bell curve|regression|correlation|variance|standard deviation|forecast|time series|hypothesis test|p-value|sample|survey|supply chain|pipeline|revenue|funnel|kpi)\b/i },
  { domain: "mathematics", concept: "derivatives", approach: "interactive", lab: "tangent", words: /\b(derivative|differentiat\w*|tangent|slope of|rate of change|chain rule|product rule|power rule)\b|d\/dx|f'\(/i },
  { domain: "mathematics", concept: "limits", approach: "interactive", lab: "secant", words: /\b(limit|secant|approaches|tends to)\b/i },
  { domain: "mathematics", concept: "integration", approach: "interactive", lab: "riemann", words: /\b(integra(l|te|tion)|area under|riemann|antiderivative)\b|∫/i },
  { domain: "mathematics", concept: "linear algebra", approach: "interactive", lab: "matrix", words: /\b(matri(x|ces)|eigen(value|vector)s?|determinant|linear (map|transformation)|vector space|basis)\b/i },
  { domain: "mathematics", concept: "algebra", approach: "derivation", words: /\b(expand|factori[sz]e|simplify|solve|equation|polynomial|quadratic|inequality|logarithm|exponent)\b|[a-z]\^\d|\(\s*[a-z0-9]+\s*[+-]/i },
  { domain: "mathematics", concept: "mathematics", approach: "animation", words: /\b(proof|prove|theorem|geometry|triangle|circle|angle|trig(onometry)?|sine|cosine|probability|prime|fraction|series|sequence|complex number)\b|[=+\-*/^]\s*\d/i },
];

export type Reading = {
  domain: DomainId;
  concept: string;
  approach: Approach;
  /** A built-in lab that demonstrates this concept, when one exists. */
  lab: string | null;
  /** Whether Trace can check worked steps for this input (maths working, today). */
  checkable: boolean;
  /** The words that decided the reading, shown to the learner. */
  matched: string | null;
  /** Said plainly when the topic is outside what is built. */
  scopeNote: string | null;
};

/** Read a request: domain, concept, approach, lab. No model call. */
export function classify(input: string): Reading {
  const text = input.slice(0, 4000);
  for (const r of RULES) {
    const m = text.match(r.words);
    if (!m) continue;
    const d = DOMAINS[r.domain];
    const lab = r.lab && LABS.some((l) => l.id === r.lab) ? r.lab : null;
    const covered = Boolean(lab) || r.domain === "mathematics";
    return {
      domain: r.domain,
      concept: r.concept,
      approach: r.approach,
      lab,
      checkable: r.domain === "mathematics" && /[=^]|\b(expand|factor|simplify|differentiate|derivative)\b/i.test(text),
      matched: m[0],
      scopeNote: covered
        ? null
        : `${d.name}: Slate will explain and animate this, but has no live lab or automatic checking for ${r.concept} yet. Treat the explanation as unverified.`,
    };
  }
  return {
    domain: "general",
    concept: "",
    approach: "explanation",
    lab: null,
    checkable: false,
    matched: null,
    scopeNote: "No checker or lab covers this topic yet: Slate will plan an explanation with visuals where they help, and mark its claims as unverified.",
  };
}

/** What the planner needs to know about a reading, in one paragraph. */
export function plannerContext(r: Reading): string {
  const d = DOMAINS[r.domain];
  const lines = [`Domain: ${d.name}${r.concept ? "; concept: " + r.concept : ""}. Preferred approach: ${APPROACH_LABEL[r.approach]}.`];
  if (r.domain === "computer-science" && /sort|search|graph/.test(r.concept)) {
    lines.push(
      `Show the algorithm executing on a small concrete input. Use an interactive of kind "${r.concept === "sorting" ? "sort" : "search"}" on the main scene so the browser and the video step through the same trace.`,
    );
  } else if (r.domain === "ai" && /descent|minima/.test(r.concept)) {
    lines.push('Show the loss curve and the parameter stepping down it. Use an interactive of kind "descent" with params for the learning rate and the start.');
  } else if (r.domain !== "mathematics") {
    lines.push("Explain with diagrams, labelled shapes and short text where formulas do not fit; use equations only where the idea genuinely needs them.");
  }
  return lines.join(" ");
}
