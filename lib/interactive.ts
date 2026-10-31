/**
 * The interactive canvas's mathematics: compile a scene's Interactive spec
 * into plain functions of the slider values, validate it, and derive a basic
 * one from a scene that plots a function but has none. Shared by the server
 * (validation, Math Checks) and the browser (the canvas), so both agree on
 * exactly what is drawn. No model call, no render: a slider move is a few
 * hundred evaluations.
 */
import { evaluate, freeVars, newEnv, type FnDef } from "./math/evaluate";
import { parseLatex, parsePlain, Unsupported, type Node } from "./math/parse";
import { SIM_DEFAULTS, type Interactive, type Scene } from "./schema";
import { adjacency, descend, search, SEARCHES, SORTS, sortTrace, type SearchAlgorithm, type SortAlgorithm } from "./sim";

export type Values = Record<string, number>;

export type Compiled = {
  spec: Interactive;
  /** y = f(x) with the current slider values. NaN outside the domain. */
  f: (x: number, values: Values) => number;
  /** Any spec expression (point, secant h, bounds, n, matrix entries). */
  value: (expr: string, values: Values) => number;
  defaults: Values;
};

function compileExpr(src: string, allowed: Set<string>): Node {
  const node = parsePlain(src);
  for (const v of freeVars(node)) {
    if (!allowed.has(v)) throw new Unsupported("unknown name '" + v + "'");
  }
  return node;
}

function run(node: Node, vars: Values): number {
  try {
    const out = evaluate(node, newEnv(vars, {}, 50_000));
    return Number.isFinite(out) ? out : NaN;
  } catch {
    return NaN;
  }
}

/** Compile a spec, or throw with a readable reason (reported as a failed check). */
export function compileInteractive(spec: Interactive): Compiled {
  const names = new Set(spec.params.map((p) => p.name));
  if (names.size !== spec.params.length) throw new Unsupported("two parameters share a name");
  if (names.has("x")) throw new Unsupported("a parameter cannot be called x");
  for (const p of spec.params) {
    if (!(p.min < p.max)) throw new Unsupported("parameter " + p.name + " has an empty range");
    if (p.value < p.min || p.value > p.max) throw new Unsupported("parameter " + p.name + " starts outside its range");
  }
  if (!(spec.x[0] < spec.x[1])) throw new Unsupported("empty x-range");

  const withX = new Set([...names, "x"]);
  const cache = new Map<string, Node>();
  const exprNode = (src: string, allowed: Set<string>) => {
    const key = src + "|" + [...allowed].join(",");
    if (!cache.has(key)) cache.set(key, compileExpr(src, allowed));
    return cache.get(key)!;
  };

  const needsCurve = spec.kind === "function" || spec.kind === "riemann" || spec.kind === "descent";
  if (needsCurve && !spec.expr) throw new Unsupported("no function to plot");
  const curve = needsCurve ? exprNode(spec.expr, withX) : null;
  // Fail now, not on the first frame, if a spec expression is unreadable.
  for (const e of [spec.point, spec.secant, spec.n, spec.rate, spec.start, spec.steps, ...(spec.bounds ?? []), ...(spec.matrix ?? [])]) {
    if (e) exprNode(e, names);
  }
  if (spec.kind === "riemann" && (!spec.bounds || !spec.n)) throw new Unsupported("Riemann sums need bounds and n");
  if (spec.kind === "matrix" && !spec.matrix) throw new Unsupported("no matrix entries");
  if (spec.kind === "descent" && (!spec.rate || !spec.start || !spec.steps)) throw new Unsupported("gradient descent needs a rate, a start and a step count");
  if (spec.kind === "sort") {
    if (!(SORTS as readonly string[]).includes(spec.algorithm)) throw new Unsupported("unknown sorting algorithm '" + spec.algorithm + "'");
    if (spec.values.length < 2) throw new Unsupported("nothing to sort");
  }
  if (spec.kind === "search") {
    if (!(SEARCHES as readonly string[]).includes(spec.algorithm)) throw new Unsupported("unknown search '" + spec.algorithm + "'");
    if (new Set(spec.nodes).size !== spec.nodes.length || spec.nodes.length < 2) throw new Unsupported("the graph needs at least two distinct nodes");
    if (spec.edges.some(([u, v]) => !spec.nodes.includes(u) || !spec.nodes.includes(v))) throw new Unsupported("an edge names a node that is not in the graph");
    if (!spec.nodes.includes(spec.source)) throw new Unsupported("the start node is not in the graph");
  }

  const defaults = Object.fromEntries(spec.params.map((p) => [p.name, p.value]));
  return {
    spec,
    defaults,
    f: (x, values) => (curve ? run(curve, { ...values, x }) : NaN),
    value: (expr, values) => (expr ? run(exprNode(expr, names), values) : NaN),
  };
}

export type Validation = { ok: true; compiled: Compiled; detail: string } | { ok: false; reason: string };

/**
 * Does the spec compile, and does it draw something at its default values?
 * A curve that is undefined over most of its x-range would show an empty
 * canvas, which is worse than no canvas.
 */
export function validateInteractive(spec: Interactive): Validation {
  let compiled: Compiled;
  try {
    compiled = compileInteractive(spec);
  } catch (e: any) {
    return { ok: false, reason: e?.message ?? String(e) };
  }
  const v = compiled.defaults;
  if (spec.kind === "function" || spec.kind === "riemann" || spec.kind === "descent") {
    const n = 200;
    let finite = 0;
    for (let i = 0; i <= n; i++) {
      const x = spec.x[0] + ((spec.x[1] - spec.x[0]) * i) / n;
      if (Number.isFinite(compiled.f(x, v))) finite++;
    }
    if (finite < n * 0.5) return { ok: false, reason: "the curve is undefined over most of its x-range" };
    if (spec.point && !Number.isFinite(compiled.f(compiled.value(spec.point, v), v))) {
      return { ok: false, reason: "the marked point is outside the curve's domain" };
    }
  }
  if (spec.kind === "riemann") {
    const a = compiled.value(spec.bounds![0], v);
    const b = compiled.value(spec.bounds![1], v);
    const n = compiled.value(spec.n, v);
    if (!(a < b) || !(n >= 1)) return { ok: false, reason: "the Riemann interval or rectangle count is invalid" };
  }
  if (spec.kind === "matrix" && spec.matrix!.some((e) => !Number.isFinite(compiled.value(e, v)))) {
    return { ok: false, reason: "a matrix entry does not evaluate" };
  }
  if (spec.kind === "descent") {
    const d = runDescent(compiled, v);
    if (!d) return { ok: false, reason: "the learning rate, start or step count does not evaluate" };
    if (d.xs.length < 2 && d.outcome !== "converged") return { ok: false, reason: "gradient descent takes no step from its start" };
  }
  if (spec.kind === "search" && search(spec.nodes, spec.edges, spec.source, spec.algorithm as SearchAlgorithm).order.length < 2) {
    return { ok: false, reason: "the start node has no edges" };
  }
  const what =
    spec.kind === "function" ? "y = " + spec.expr
    : spec.kind === "riemann" ? "Riemann sums of y = " + spec.expr
    : spec.kind === "descent" ? "gradient descent on y = " + spec.expr
    : spec.kind === "sort" ? spec.algorithm + " sort of " + spec.values.length + " values"
    : spec.kind === "search" ? spec.algorithm.toUpperCase() + " from " + spec.source + " on " + spec.nodes.length + " nodes"
    : "a 2×2 matrix";
  const sliders = spec.params.length ? " with " + spec.params.map((p) => p.name).join(", ") + " adjustable" : "";
  return { ok: true, compiled, detail: what + sliders + "; evaluates across its whole range." };
}

/** Gradient descent with the spec's own expressions at these slider values; null when they do not evaluate. */
export function runDescent(c: Compiled, values: Values) {
  const rate = c.value(c.spec.rate, values);
  const start = c.value(c.spec.start, values);
  const steps = c.value(c.spec.steps, values);
  if (![rate, start, steps].every(Number.isFinite) || rate <= 0) return null;
  return descend((x) => c.f(x, values), start, rate, steps, c.spec.x);
}

/** The sort trace and the search trace for a spec: what the canvas steps through and the video animates. */
export function runSort(spec: Interactive) {
  return sortTrace(spec.values, spec.algorithm as SortAlgorithm);
}

export function runSearch(spec: Interactive) {
  return search(spec.nodes, spec.edges, spec.source, spec.algorithm as SearchAlgorithm);
}

export { adjacency };

/** Riemann sum with the sample point at the left edge, as the video draws it. */
export function riemannSum(f: (x: number) => number, a: number, b: number, n: number) {
  const k = Math.max(1, Math.min(400, Math.round(n)));
  const w = (b - a) / k;
  let s = 0;
  for (let i = 0; i < k; i++) s += f(a + i * w) * w;
  return s;
}

export function simpsonIntegral(f: (x: number) => number, a: number, b: number) {
  const n = 400;
  const h = (b - a) / n;
  let s = f(a) + f(b);
  for (let i = 1; i < n; i++) s += (i % 2 ? 4 : 2) * f(a + i * h);
  return (s * h) / 3;
}

export function slopeAt(f: (x: number) => number, x: number) {
  const h = 1e-5 * Math.max(1, Math.abs(x));
  return (f(x + h) - f(x - h)) / (2 * h);
}

// ---------------------------------------------------------------------------
// Deriving a canvas from a scene that has none
// ---------------------------------------------------------------------------

/** Rewrite a parsed LaTeX tree as plain syntax, so a canvas can reuse it. */
function toPlain(n: Node): string {
  const p = (c: Node) => (c.k === "num" || c.k === "sym" || c.k === "fn" ? toPlain(c) : "(" + toPlain(c) + ")");
  switch (n.k) {
    case "num":
      return String(n.v);
    case "sym":
      return n.name;
    case "neg":
      return "-" + p(n.a);
    case "bin":
      return p(n.a) + (n.op === "*" ? "*" : n.op) + p(n.b);
    case "fn":
      return n.name + "(" + n.args.map(toPlain).join(", ") + ")";
    case "abs":
      return "abs(" + toPlain(n.a) + ")";
    case "apply":
      if (n.primes) throw new Unsupported("derivative");
      return n.name + "*(" + toPlain(n.arg) + ")";
    default:
      throw new Unsupported(n.k);
  }
}

const FN_SPEC =
  /^\s*(?:y|[A-Za-z](?:\(\s*x\s*\))?)\s*=\s*(.+?)\s*(?:,?\s*(?:on|for|over|x\s*(?:in|\\in|∈))\s*\[\s*([^,\]]+)\s*,\s*([^\]]+)\]\s*)?\s*\.?$/;

function bound(text: string): number | null {
  const s = text.trim().replace(/π/g, "\\pi");
  try {
    const st = parseLatex(s);
    if (st.sides.length !== 1) return null;
    const v = evaluate(st.sides[0], newEnv());
    return Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}

/**
 * "f(x) = x^2 on [0, 3]" (a Graph object's content) -> a function explorer
 * with a point and its tangent. Only for scenes whose curve has no free
 * parameters, so the canvas shows exactly the curve the video draws.
 */
export function deriveInteractive(scene: Scene, fns: Record<string, FnDef> = {}): Interactive | null {
  for (const o of scene.objects) {
    if (!/graph|plot|curve|function|tangent|secant|area|riemann/i.test(o.type + " " + o.content)) continue;
    const m = o.content.match(FN_SPEC);
    if (!m) continue;
    let expr: string;
    try {
      const st = parseLatex(m[1].replace(/π/g, "\\pi"));
      if (st.sides.length !== 1) continue;
      const vars = freeVars(st.sides[0], fns);
      if ([...vars].some((v) => v !== "x")) continue;
      expr = toPlain(st.sides[0]);
    } catch {
      continue;
    }
    const lo = m[2] ? bound(m[2]) : null;
    const hi = m[3] ? bound(m[3]) : null;
    const x: [number, number] = lo != null && hi != null && lo < hi ? [lo, hi] : [-4, 4];
    const span = x[1] - x[0];
    const riemann = /riemann|rectangle|area|integral/i.test(scene.visual + " " + scene.goal + " " + o.type);
    const spec: Interactive = riemann
      ? {
          ...SIM_DEFAULTS,
          kind: "riemann",
          expr,
          params: [{ name: "n", label: "rectangles", min: 1, max: 64, step: 1, value: 4 }],
          x,
          y: null,
          point: "",
          tangent: false,
          secant: "",
          bounds: [String(x[0]), String(x[1])],
          n: "n",
          matrix: null,
          prompt: "Add rectangles and watch the sum close in on the area.",
        }
      : {
          ...SIM_DEFAULTS,
          kind: "function",
          expr,
          params: [{ name: "a", label: "point", min: x[0], max: x[1], step: span / 200, value: x[0] + span / 3 }],
          x,
          y: null,
          point: "a",
          tangent: true,
          secant: "",
          bounds: null,
          n: "",
          matrix: null,
          prompt: "Slide the point along the curve and watch the tangent's slope change.",
        };
    if (validateInteractive(spec).ok) return spec;
  }
  return null;
}
