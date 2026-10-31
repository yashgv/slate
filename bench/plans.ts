/**
 * Representative storyboards, shaped like the planner's output, for the
 * template tests, the renderer fixtures (bench/gen-fixtures.ts) and the
 * pipeline benchmark (bench/pipeline-bench.test.ts). Hand-written so no model
 * call is needed to exercise everything after planning.
 */
import { parsePlan, type Plan } from "../lib/schema";

const style = { background: "#0f141a", palette: ["#7dd3fc", "#fbbf24", "#f472b6", "#4ade80"], font: "sans-serif" };
const look = { glow: false, emphasis: "" };

export const PLANS: Record<string, Plan> = {
  algebra: parsePlan({
    title: "Solving a linear equation",
    story: "What value of x balances 2x + 3 = 11? Undo each operation on both sides. The balance gives x = 4.",
    insight: "Whatever you do to one side, do to the other.",
    notation: [{ symbol: "x", meaning: "the unknown", color: "#7dd3fc" }],
    style,
    scenes: [
      {
        id: 1, title: "A balance", goal: "See the equation as a balance", visual: "the title", narration: "Which x keeps both sides equal?",
        objects: [], equations: [], threeD: false, look, derivation: [], interactive: null,
        frames: [{ t: 0, action: "TitleCard", targets: [], duration: 3, detail: "pose the question" }, { t: 3, action: "Caption", targets: [], duration: 2, detail: "" }],
      },
      {
        id: 2, title: "Undo each step", goal: "Isolate x", visual: "the equation simplifying", narration: "Subtract 3, then divide by 2.",
        objects: [{ id: "eq", type: "MathTex", content: "2x + 3 = 11" }], threeD: false, look, interactive: null,
        equations: ["2x + 3 = 11", "2x = 8", "x = 4"],
        derivation: [
          { latex: "2x + 3 = 11", relation: "start", why: "" },
          { latex: "2x = 8", relation: "implies", why: "subtract 3 from both sides" },
          { latex: "x = 4", relation: "implies", why: "divide both sides by 2" },
        ],
        frames: [{ t: 0, action: "Derive", targets: ["eq"], duration: 5, detail: "morph step by step" }, { t: 5, action: "Highlight", targets: ["eq"], duration: 1, detail: "" }],
      },
      {
        id: 3, title: "Check", goal: "Remember the rule", visual: "takeaway", narration: "Check: 2 times 4 plus 3 is 11.",
        objects: [], equations: [], threeD: false, look, derivation: [], interactive: null,
        frames: [{ t: 0, action: "Outro", targets: [], duration: 3, detail: "the rule" }],
      },
    ],
  }),

  transformation: parsePlan({
    title: "Completing the square",
    story: "Rewrite x^2 + 6x + 5 so the vertex shows. Add and subtract 9. The square appears.",
    insight: "Completing the square reveals the vertex.",
    notation: [{ symbol: "x", meaning: "input", color: "#7dd3fc" }],
    style,
    scenes: [
      {
        id: 1, title: "Complete the square", goal: "Rewrite the quadratic in vertex form", visual: "an expression reshaping", narration: "Half of 6 is 3, and 3 squared is 9.",
        objects: [], threeD: false, look, interactive: null,
        equations: ["x^2 + 6x + 5", "= x^2 + 6x + 9 - 4", "= (x+3)^2 - 4"],
        derivation: [
          { latex: "x^2 + 6x + 5", relation: "start", why: "" },
          { latex: "= x^2 + 6x + 9 - 4", relation: "equals", why: "add and subtract 9" },
          { latex: "= (x+3)^2 - 4", relation: "equals", why: "factor the perfect square" },
        ],
        frames: [{ t: 0, action: "Derive", targets: [], duration: 6, detail: "" }],
      },
    ],
  }),

  derivative: parsePlan({
    title: "Why the derivative of x^2 is 2x",
    story: "How steep is a parabola at a point? Secants approach the tangent; the algebra confirms the slope.",
    insight: "The derivative is the limit of secant slopes.",
    notation: [{ symbol: "h", meaning: "the step", color: "#fbbf24" }, { symbol: "x", meaning: "input", color: "#7dd3fc" }],
    style,
    scenes: [
      {
        id: 1, title: "Secants", goal: "See secant lines approach the tangent", visual: "A secant swinging into a tangent",
        narration: "Slide h toward 0.", equations: [], threeD: false, look, derivation: [],
        objects: [{ id: "graph", type: "Graph", content: "f(x) = x^2 on [0, 3]", color: "#7dd3fc", position: "LEFT" }],
        frames: [
          { t: 0, action: "TitleCard", targets: [], duration: 2, detail: "" },
          { t: 2, action: "Trace", targets: ["graph"], duration: 2, detail: "trace the parabola" },
          { t: 4, action: "Track", targets: ["graph"], duration: 3, detail: "h shrinks and the secant swings into the tangent" },
        ],
        interactive: {
          kind: "function", expr: "x^2",
          params: [{ name: "a", label: "point", min: 0, max: 3, step: 0.01, value: 1 }, { name: "h", label: "step", min: 0.01, max: 1.5, step: 0.01, value: 1.5 }],
          x: [0, 3], y: null, point: "a", tangent: true, secant: "h", bounds: null, n: "", matrix: null, prompt: "Shrink h.",
        },
      },
      {
        id: 2, title: "The algebra", goal: "Compute the limit of the secant slope", visual: "The quotient simplifying",
        narration: "As h goes to 0, the slope is 2.", threeD: false, objects: [], look, interactive: null,
        equations: ["\\frac{(1+h)^2-1}{h}", "\\frac{2h+h^2}{h}", "2+h"],
        frames: [{ t: 0, action: "Derive", targets: [], duration: 4, detail: "simplify" }, { t: 4, action: "Outro", targets: [], duration: 2, detail: "" }],
        derivation: [
          { latex: "\\frac{(1+h)^2-1}{h}", relation: "start", why: "" },
          { latex: "\\frac{2h+h^2}{h}", relation: "equals", why: "expand the square" },
          { latex: "2+h", relation: "equals", why: "cancel h" },
        ],
      },
    ],
  }),

  graph: parsePlan({
    title: "What a does to a x^2",
    story: "Scale a parabola by a. Watch it stretch and flip.",
    insight: "The coefficient a stretches the parabola, and its sign flips it.",
    notation: [{ symbol: "a", meaning: "the coefficient", color: "#f472b6" }],
    style,
    scenes: [
      {
        id: 1, title: "Stretching a parabola", goal: "See how a reshapes y = a x^2", visual: "the curve breathing as a changes",
        narration: "As a shrinks the curve opens; below zero it flips.", equations: ["y = a x^2"], threeD: false, look, derivation: [],
        objects: [{ id: "ax", type: "Axes", content: "x in [-3, 3]" }, { id: "g", type: "Graph", content: "y = a x^2 on [-3, 3]" }],
        frames: [{ t: 0, action: "Trace", targets: ["g"], duration: 2, detail: "" }, { t: 2, action: "Track", targets: ["g"], duration: 3, detail: "a from 1 to -1" }],
        interactive: {
          kind: "function", expr: "a*x^2", params: [{ name: "a", label: "a", min: -1, max: 2, step: 0.1, value: 1 }],
          x: [-3, 3], y: [-9, 9], point: "", tangent: false, secant: "", bounds: null, n: "", matrix: null, prompt: "Drag a below zero.",
        },
      },
    ],
  }),

  riemann: parsePlan({
    title: "Area under x^2",
    story: "Rectangles under y = x^2 on [0, 2]. More rectangles, better estimate. They converge to 8/3.",
    insight: "The integral is the limit of Riemann sums.",
    notation: [],
    style,
    scenes: [
      {
        id: 1, title: "Rectangles refine", goal: "Watch Riemann sums approach the area", visual: "rectangles thinning",
        narration: "Double the rectangles; the gap shrinks.", threeD: false, look, derivation: [],
        equations: ["\\int_0^2 x^2\\,dx = \\frac{8}{3}"],
        objects: [{ id: "ax", type: "Axes", content: "" }, { id: "r", type: "RiemannSum", content: "" }],
        frames: [{ t: 0, action: "Trace", targets: [], duration: 2, detail: "" }, { t: 2, action: "Refine", targets: ["r"], duration: 5, detail: "n = 4, 8, 16, 32" }],
        interactive: {
          kind: "riemann", expr: "x^2", params: [{ name: "n", label: "rectangles", min: 4, max: 32, step: 1, value: 4 }],
          x: [0, 2.2], y: null, point: "", tangent: false, secant: "", bounds: ["0", "2"], n: "n", matrix: null, prompt: "Add rectangles.",
        },
      },
    ],
  }),

  matrix: parsePlan({
    title: "A shear",
    story: "The matrix [[1,1],[0,1]] slides the plane sideways. Areas stay the same.",
    insight: "A shear keeps area: its determinant is 1.",
    notation: [],
    style,
    scenes: [
      {
        id: 1, title: "Shearing the plane", goal: "See a shear act on the grid", visual: "the grid slanting",
        narration: "i-hat stays put; j-hat leans over.", threeD: false, look, derivation: [], equations: [],
        objects: [{ id: "plane", type: "NumberPlane", content: "" }, { id: "m", type: "Matrix", content: "[[1,1],[0,1]]" }],
        frames: [{ t: 0, action: "Create", targets: ["plane"], duration: 1, detail: "" }, { t: 1, action: "ApplyMatrix", targets: ["plane"], duration: 3, detail: "" }],
        interactive: {
          kind: "matrix", expr: "", params: [], x: [-4, 4], y: null, point: "", tangent: false, secant: "", bounds: null, n: "",
          matrix: ["1", "1", "0", "1"], prompt: "Change the top-right entry.",
        },
      },
    ],
  }),
};
