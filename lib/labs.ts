/**
 * Lab: the built-in experiments. Each is an Interactive spec (lib/schema.ts),
 * the same model a lesson scene carries, so a lab can be dropped into a lesson
 * and rendered by the matching Manim template (lib/templates.ts) unchanged.
 *
 * Every lab here is validated by tests/labs.test.ts: it compiles, draws at its
 * defaults, and its template produces a scene. A topic is listed only when it
 * has a working lab; the domain catalogue (lib/domains.ts) says plainly what
 * is not built yet.
 */
import { SIM_DEFAULTS, type Interactive } from "./schema";
import type { DomainId } from "./domains";

export type Lab = {
  id: string;
  title: string;
  domain: DomainId;
  concept: string;
  /** One line under the title: the question the experiment answers. */
  question: string;
  /** What the learner should notice, and why it happens: shown beside the controls. */
  insight: string;
  /** Units of each parameter, for the controls' labels. */
  units: Record<string, string>;
  spec: Interactive;
  /** Related labs and concepts, each with the reason they connect. */
  related: { id: string; why: string }[];
};

const base = (s: Partial<Interactive> & Pick<Interactive, "kind">): Interactive => ({
  ...SIM_DEFAULTS,
  expr: "",
  params: [],
  x: [-4, 4],
  y: null,
  point: "",
  tangent: false,
  secant: "",
  bounds: null,
  n: "",
  matrix: null,
  prompt: "",
  ...s,
});

export const LABS: Lab[] = [
  {
    id: "tangent",
    title: "The derivative as a slope",
    domain: "mathematics",
    concept: "derivatives",
    question: "What does f'(a) measure, geometrically?",
    insight:
      "The tangent touches the curve at one point and has the curve's slope there. Where the curve is steep the slope is large; at the bottom of the parabola it is 0, because the curve stops falling and starts rising.",
    units: { a: "" },
    spec: base({
      kind: "function",
      expr: "x^2 - 2*x",
      params: [{ name: "a", label: "point a", min: -2, max: 4, step: 0.05, value: 2.5 }],
      x: [-2, 4],
      point: "a",
      tangent: true,
      prompt: "Slide a and watch the slope. Where is it zero?",
    }),
    related: [
      { id: "secant", why: "the tangent is the limit of secant lines" },
      { id: "descent", why: "gradient descent follows the slope downhill" },
    ],
  },
  {
    id: "secant",
    title: "From secant to tangent",
    domain: "mathematics",
    concept: "limits",
    question: "Why is the derivative a limit?",
    insight:
      "The secant through x = 1 and x = 1 + h has slope (f(1+h) − f(1))/h. As h shrinks, the second point slides onto the first and the slope settles on one number: the derivative, 2 for x² at 1.",
    units: { h: "" },
    spec: base({
      kind: "function",
      expr: "x^2",
      params: [{ name: "h", label: "gap h", min: 0.01, max: 2, step: 0.01, value: 1.5 }],
      x: [-1, 3.5],
      point: "1",
      secant: "h",
      prompt: "Shrink h towards 0 and read the slope.",
    }),
    related: [{ id: "tangent", why: "the number the secant settles on is the tangent's slope" }],
  },
  {
    id: "riemann",
    title: "Area as a sum of rectangles",
    domain: "mathematics",
    concept: "integration",
    question: "How can adding rectangles give an exact area?",
    insight:
      "Each rectangle's height is the curve's value at its left edge. More, thinner rectangles miss less of the region, so the sum closes in on the integral from 0 to 3 of x², which is exactly 9.",
    units: { n: "rectangles" },
    spec: base({
      kind: "riemann",
      expr: "x^2",
      params: [{ name: "n", label: "rectangles", min: 1, max: 64, step: 1, value: 4 }],
      x: [0, 3],
      bounds: ["0", "3"],
      n: "n",
      prompt: "Add rectangles and watch the error shrink.",
    }),
    related: [{ id: "tangent", why: "integration and differentiation undo each other" }],
  },
  {
    id: "matrix",
    title: "A matrix moves the whole plane",
    domain: "mathematics",
    concept: "linear-transformations",
    question: "What does a 2×2 matrix do to space?",
    insight:
      "The first column is where the x-arrow lands, the second is where the y-arrow lands; every other point follows along. The unit square's new area is the determinant ad − bc, and a negative determinant means the plane was flipped.",
    units: { a: "", b: "", c: "", d: "" },
    spec: base({
      kind: "matrix",
      params: [
        { name: "a", label: "a", min: -2, max: 2, step: 0.1, value: 1 },
        { name: "b", label: "b", min: -2, max: 2, step: 0.1, value: 1 },
        { name: "c", label: "c", min: -2, max: 2, step: 0.1, value: 0 },
        { name: "d", label: "d", min: -2, max: 2, step: 0.1, value: 1 },
      ],
      matrix: ["a", "b", "c", "d"],
      prompt: "Make the determinant zero. What happens to the square?",
    }),
    related: [],
  },
  {
    id: "descent",
    title: "Gradient descent and the learning rate",
    domain: "ai",
    concept: "gradient-descent",
    question: "Why does a learning rate that is too large make training diverge?",
    insight:
      "Each step moves against the slope, by the learning rate times the slope. Near a minimum with curvature f'', the distance to the minimum is multiplied by 1 − η·f'' every step: inside (−1, 1) it shrinks, outside it grows.",
    units: { eta: "", x0: "", steps: "steps" },
    spec: base({
      kind: "descent",
      expr: "0.5*(x - 1)^2 + 0.5",
      params: [
        { name: "eta", label: "learning rate η", min: 0.05, max: 2.2, step: 0.05, value: 0.4 },
        { name: "x0", label: "start x₀", min: -3, max: 5, step: 0.1, value: -2.5 },
        { name: "steps", label: "steps", min: 1, max: 30, step: 1, value: 12 },
      ],
      x: [-3, 5],
      y: [0, 9],
      rate: "eta",
      start: "x0",
      steps: "steps",
      prompt: "Raise η past 2 and watch every step overshoot further.",
    }),
    related: [
      { id: "tangent", why: "the step size is the learning rate times the tangent's slope" },
      { id: "descent-bumpy", why: "on a curve with two valleys, where you start decides where you end" },
    ],
  },
  {
    id: "descent-bumpy",
    title: "Local minima",
    domain: "ai",
    concept: "optimisation",
    question: "Does gradient descent always find the lowest point?",
    insight:
      "Gradient descent only sees the slope where it stands. Start on the left and it settles in the left valley, even though the right valley is lower: it finds a minimum, not the minimum.",
    units: { eta: "", x0: "" },
    spec: base({
      kind: "descent",
      expr: "0.1*x^4 - 0.9*x^2 + 0.35*x + 2.5",
      params: [
        { name: "eta", label: "learning rate η", min: 0.02, max: 0.6, step: 0.01, value: 0.15 },
        { name: "x0", label: "start x₀", min: -3, max: 3, step: 0.05, value: -2.6 },
      ],
      x: [-3.2, 3.2],
      y: [0, 6],
      rate: "eta",
      start: "x0",
      steps: "25",
      prompt: "Move the start across the hump in the middle.",
    }),
    related: [{ id: "descent", why: "the same update rule, on a curve with more than one valley" }],
  },
  {
    id: "projectile",
    title: "Projectile motion",
    domain: "physics",
    concept: "kinematics",
    question: "Which launch angle throws furthest?",
    insight:
      "Height is y = x·tan θ − g·x² / (2v²·cos²θ): a parabola. Its range is v²·sin(2θ)/g, largest when 2θ = 90°, so 45° goes furthest, and angles equally far from 45° land in the same place.",
    units: { v: "m/s", theta: "°" },
    spec: base({
      kind: "function",
      expr: "x*tan(theta*pi/180) - 9.81*x^2/(2*v^2*cos(theta*pi/180)^2)",
      params: [
        { name: "v", label: "launch speed v", min: 5, max: 20, step: 0.5, value: 14 },
        { name: "theta", label: "angle θ", min: 10, max: 80, step: 1, value: 30 },
      ],
      x: [0, 42],
      y: [0, 20],
      prompt: "Try 30° and 60°. Where does each land?",
    }),
    related: [],
  },
  {
    id: "sorting",
    title: "How sorting algorithms work",
    domain: "computer-science",
    concept: "sorting",
    question: "Why is merge sort faster than bubble sort on large inputs?",
    insight:
      "Bubble, insertion and selection sort compare neighbours or scan the rest of the array, about n²/2 comparisons for n values. Merge sort splits the array in half, sorts each half and merges them: about n·log₂n comparisons.",
    units: {},
    spec: base({
      kind: "sort",
      algorithm: "bubble",
      values: [5, 2, 8, 1, 9, 3, 7, 4],
      prompt: "Step through bubble sort, then switch to merge sort on the same array and compare the counts.",
    }),
    related: [],
  },
  {
    id: "search",
    title: "Breadth-first vs depth-first search",
    domain: "computer-science",
    concept: "graph-search",
    question: "Why does BFS find shortest paths and DFS not?",
    insight:
      "BFS keeps a queue: it finishes every node one hop away before any node two hops away, so the first time it reaches a node is along a shortest path. DFS keeps a stack and dives as deep as it can before backing up.",
    units: {},
    spec: base({
      kind: "search",
      algorithm: "bfs",
      nodes: ["A", "B", "C", "D", "E", "F", "G"],
      edges: [["A", "B"], ["A", "C"], ["B", "D"], ["C", "D"], ["C", "E"], ["D", "F"], ["E", "F"], ["F", "G"], ["A", "G"]],
      source: "A",
      prompt: "Run BFS, then DFS, from A. Which reaches G sooner?",
    }),
    related: [],
  },
];

export const LAB_IDS = LABS.map((l) => l.id);

export function labById(id: string): Lab | null {
  return LABS.find((l) => l.id === id) ?? null;
}
