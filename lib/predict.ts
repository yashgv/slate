/**
 * Predict before revealing: questions about what an experiment will do,
 * generated from the experiment itself. Every answer key is computed by the
 * same simulation the lab draws (lib/sim.ts, lib/interactive.ts), never
 * written by a model, so a question cannot be wrong about its own answer.
 *
 * A question is identified by (lab, variant, seed): the server regenerates it
 * from those to check an answer, so the key never has to reach the browser.
 */
import { compileInteractive, runDescent, slopeAt } from "./interactive";
import { labById, type Lab } from "./labs";
import { depths, search, seededValues, sortTrace } from "./sim";

export type Prediction = {
  lab: string;
  seed: number;
  /** What the learner is asked, with the setting it applies to. */
  prompt: string;
  choices: string[];
  /** Index of the right choice. Stripped before the question is sent (see publicQuestion). */
  answer: number;
  /** Why, from the computed run: shown after they commit to an answer. */
  explanation: string;
  /** Slider values (or input) the question is about, so the lab can show the reveal. */
  setting: Record<string, number | string>;
};

function rng(seed: number) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = <T,>(r: () => number, xs: T[]) => xs[Math.floor(r() * xs.length)];

/** Shuffle the choices deterministically and return the new index of the right one. */
function arrange(r: () => number, right: string, wrong: string[]) {
  const all = [right, ...[...new Set(wrong)].filter((w) => w !== right)].slice(0, 4);
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [all[i], all[j]] = [all[j], all[i]];
  }
  return { choices: all, answer: all.indexOf(right) };
}

export function predictionFor(lab: Lab, seed: number): Prediction | null {
  const r = rng(seed * 7919 + lab.id.length);
  const spec = lab.spec;
  if (spec.kind === "descent") {
    const c = compileInteractive(spec);
    const eta = pick(r, [0.2, 0.6, 1.0, 1.6, 1.9, 2.0, 2.1]);
    const values: Record<string, number> = { ...c.defaults, ...(spec.params.some((p) => p.name === "eta") ? { eta } : {}) };
    const d = runDescent(c, values);
    if (!d) return null;
    const label = { converged: "It converges to the minimum", running: "It converges to the minimum", oscillating: "It bounces between two points forever", diverged: "It diverges: every step overshoots further" }[d.outcome];
    return {
      lab: lab.id,
      seed,
      prompt: `With learning rate η = ${eta} and the start at x₀ = ${values.x0 ?? c.value(spec.start, values)}, what will gradient descent do?`,
      ...arrange(r, label, ["It converges to the minimum", "It bounces between two points forever", "It diverges: every step overshoots further"]),
      explanation: d.why,
      setting: values,
    };
  }
  if (spec.kind === "sort") {
    const algorithm = pick(r, ["bubble", "insertion", "selection", "merge"]);
    const values = seededValues(6, Math.floor(r() * 1e6));
    const t = sortTrace(values, algorithm as "bubble");
    const right = String(t.comparisons);
    const wrong = [t.comparisons - 3, t.comparisons + 2, 15, t.comparisons + 5, 6].filter((n) => n > 0).map(String);
    return {
      lab: lab.id,
      seed,
      prompt: `How many comparisons will ${algorithm} sort make on [${values.join(", ")}]?`,
      ...arrange(r, right, wrong),
      explanation: `Stepping through it: ${t.comparisons} comparisons and ${t.writes} writes. ${algorithm === "merge" ? "Merge sort compares only while merging two sorted halves." : "This algorithm compares elements pairwise as it scans."}`,
      setting: { algorithm, values: values.join(",") },
    };
  }
  if (spec.kind === "search") {
    const algorithm = pick(r, ["bfs", "dfs"]);
    const t = search(spec.nodes, spec.edges, spec.source, algorithm as "bfs");
    const other = search(spec.nodes, spec.edges, spec.source, algorithm === "bfs" ? "dfs" : "bfs");
    const target = pick(r, t.order.slice(2));
    const right = String(t.order.indexOf(target) + 1);
    const wrong = [String(other.order.indexOf(target) + 1), String(t.order.indexOf(target)), String(t.order.indexOf(target) + 2), "1"];
    return {
      lab: lab.id,
      seed,
      prompt: `Starting at ${spec.source}, ${algorithm.toUpperCase()} visits the nodes one at a time. In which position is ${target} visited?`,
      ...arrange(r, right, wrong),
      explanation: `${algorithm.toUpperCase()} visits ${t.order.join(" → ")}.${algorithm === "bfs" ? ` ${target} is ${depths(t)[target]} hops from ${spec.source}, so it waits until every closer node is done.` : ""}`,
      setting: { algorithm, target },
    };
  }
  if (spec.kind === "function" && spec.tangent && spec.point) {
    const c = compileInteractive(spec);
    const p = spec.params.find((q) => q.name === spec.point);
    if (!p) return null;
    const a = Number((p.min + r() * (p.max - p.min)).toFixed(1));
    const m = slopeAt((x) => c.f(x, { ...c.defaults, [p.name]: a }), a);
    const right = Math.abs(m) < 0.05 ? "Zero: the curve is flat there" : m > 0 ? "Positive: the curve rises" : "Negative: the curve falls";
    return {
      lab: lab.id,
      seed,
      prompt: `At ${p.name} = ${a} on y = ${spec.expr}, is the tangent's slope positive, negative or zero?`,
      ...arrange(r, right, ["Positive: the curve rises", "Negative: the curve falls", "Zero: the curve is flat there"]),
      explanation: `The slope there is f'(${a}) ≈ ${m.toFixed(3)}.`,
      setting: { [p.name]: a },
    };
  }
  if (spec.kind === "function" && spec.params.some((p) => p.name === "theta")) {
    // Projectile: which of two angles lands further (range v² sin 2θ / g).
    const v = 14;
    const a = pick(r, [20, 30, 35, 40]);
    const b = pick(r, [50, 55, 60, 70]);
    const range = (deg: number) => (v * v * Math.sin((2 * deg * Math.PI) / 180)) / 9.81;
    const [ra, rb] = [range(a), range(b)];
    const right = Math.abs(ra - rb) < 0.05 ? "They land in the same place" : ra > rb ? `${a}° lands further` : `${b}° lands further`;
    return {
      lab: lab.id,
      seed,
      prompt: `At ${v} m/s, which lands further: a launch at ${a}° or at ${b}°?`,
      ...arrange(r, right, [`${a}° lands further`, `${b}° lands further`, "They land in the same place"]),
      explanation: `Range = v²·sin(2θ)/g: ${a}° gives ${ra.toFixed(2)} m, ${b}° gives ${rb.toFixed(2)} m. Angles equally far from 45° land together.`,
      setting: { v, theta: a },
    };
  }
  return null;
}

/** The question without its key, for the browser. */
export function publicQuestion(p: Prediction) {
  const { answer: _answer, explanation: _explanation, ...rest } = p;
  return rest;
}

export function questionFor(labId: string, seed: number) {
  const lab = labById(labId);
  return lab ? predictionFor(lab, seed) : null;
}
