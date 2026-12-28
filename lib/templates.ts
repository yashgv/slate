/**
 * Trusted scene templates: storyboard scene -> Manim class, with no model call.
 *
 * A scene whose beats and objects are all covered by one template is compiled
 * here from its spec, in the house style, from known-good motionkit helpers:
 *
 *   card        title card, section card, closing takeaway
 *   derivation  equations and derivation steps, each step's reason shown
 *   graph       y = f(x) traced, with a sliding tangent, a shrinking secant,
 *               a marked point or a coefficient sweep (from `interactive`)
 *   riemann     rectangles refining toward the area (from `interactive`)
 *   matrix      a 2x2 matrix acting on the plane (from `interactive`)
 *   descent     gradient descent stepping down y = f(x) (from `interactive`)
 *   sort        a sorting algorithm on an array, step by step (from `interactive`)
 *   search      BFS / DFS across a graph, visit by visit (from `interactive`)
 *   picture     real things drawn from numbers: a balance, trains, a tank, cubes,
 *               tiles, fraction bars, or how something works (from `picture`)
 *
 * The last three embed frames computed by lib/sim.ts, the same function the
 * browser lab steps through, so the video shows exactly the lab's trace.
 *
 * Every number on screen is computed from the scene's own expression, here
 * (lib/math, the same evaluator as Math Checks and the browser canvas) or in
 * Python from the same expression; tests/templates.test.ts checks the two agree.
 * Anything a template does not cover (3D, unknown beats, objects it cannot
 * draw, expressions outside the evaluator) is left to the model, whose code
 * still goes through the renderer's sandbox and checks. Templates never
 * bypass either: their output is checked and rendered like any other scene.
 */
import { compileInteractive, riemannSum, runDescent, runSearch, runSort, simpsonIntegral, validateInteractive } from "./interactive";
import { circleLayout, depths, sortComplexity, type SortAlgorithm } from "./sim";
import { evaluate, newEnv } from "./math/evaluate";
import { parsePlain, Unsupported, type Node } from "./math/parse";
import { validatePicture } from "./pictures";
import { ACTIONS, type Plan, type RenderOptions, type Scene } from "./schema";

export type TemplateKind = "card" | "derivation" | "graph" | "riemann" | "matrix" | "descent" | "sort" | "search" | "picture";

const CHROME = ["TitleCard", "Header", "Caption", "Outro", "Wait"];
const SHOW = ["Write", "FadeIn", "FadeOut", "Reveal", "PopIn", "Create", "Indicate", "Circumscribe", "Highlight", "Sweep"];
const DERIVE = ["Derive", "Morph", "Transform", "ReplacementTransform"];

/** What each template can stand behind: every beat and object of the scene must be in its lists. */
const COVERS: Record<Exclude<TemplateKind, "picture">, { actions: Set<string>; objects: Set<string> }> = {
  card: {
    actions: new Set([...CHROME, "Write", "FadeIn", "Reveal", "PopIn", "Indicate"]),
    objects: new Set(["Text", "VGroup"]),
  },
  derivation: {
    actions: new Set([...CHROME, ...SHOW, ...DERIVE]),
    objects: new Set(["MathTex", "Text", "VGroup"]),
  },
  graph: {
    actions: new Set([...CHROME, ...SHOW, ...DERIVE, "Trace", "Track"]),
    objects: new Set(["Axes", "Graph", "Tangent", "Secant", "Dot", "GlowDot", "ValueTracker", "DecimalNumber",
      "MathTex", "Text", "Line", "DashedLine", "VGroup"]),
  },
  riemann: {
    actions: new Set([...CHROME, ...SHOW, ...DERIVE, "Trace", "Track", "Refine"]),
    objects: new Set(["Axes", "Graph", "Area", "RiemannSum", "ValueTracker", "DecimalNumber", "MathTex", "Text",
      "Dot", "GlowDot", "VGroup"]),
  },
  matrix: {
    actions: new Set([...CHROME, ...SHOW, ...DERIVE, "ApplyMatrix", "GrowArrow"]),
    objects: new Set(["NumberPlane", "Vector", "Matrix", "Polygon", "MathTex", "Text", "Arrow", "Dot", "VGroup", "Line"]),
  },
  descent: {
    actions: new Set([...CHROME, ...SHOW, ...DERIVE, "Trace", "Track", "GrowArrow", "MoveAlongPath"]),
    objects: new Set(["Axes", "Graph", "Dot", "GlowDot", "Arrow", "Tangent", "ValueTracker", "DecimalNumber", "MathTex", "Text", "Line", "DashedLine", "VGroup"]),
  },
  sort: {
    actions: new Set([...CHROME, ...SHOW, ...DERIVE, "Shift", "Track"]),
    objects: new Set(["BarChart", "Rectangle", "Text", "MathTex", "VGroup", "Array", "Bars"]),
  },
  search: {
    actions: new Set([...CHROME, ...SHOW, ...DERIVE, "Track", "GrowArrow"]),
    objects: new Set(["Graph", "Dot", "Circle", "Line", "Arrow", "Text", "MathTex", "VGroup", "Node", "Edge"]),
  },
};

const KNOWN_ACTIONS = new Set<string>(ACTIONS);

export function templatesEnabled() {
  return (process.env.TEMPLATES ?? "on").toLowerCase() !== "off";
}

/** Which template can draw this scene, or why none can. */
export function templateFor(scene: Scene): { kind: TemplateKind } | { kind: null; reason: string } {
  // A picture draws itself from its numbers: the scene's beats and objects are not used.
  if (scene.picture && validatePicture(scene.picture).ok) return { kind: "picture" };
  if (scene.threeD) return { kind: null, reason: "3D scene" };
  const unknown = scene.frames.find((f) => !KNOWN_ACTIONS.has(f.action));
  if (unknown) return { kind: null, reason: "unsupported action " + unknown.action };

  let kind: Exclude<TemplateKind, "picture">;
  if (scene.interactive) {
    const v = validateInteractive(scene.interactive);
    if (!v.ok) return { kind: null, reason: "interactive model invalid: " + v.reason };
    kind = scene.interactive.kind === "function" ? "graph" : scene.interactive.kind;
    try {
      // The curve must translate to Python exactly (no calculus nodes, known names only).
      if (kind === "graph" || kind === "riemann" || kind === "descent") py(parsePlain(scene.interactive.expr), staticNames(scene));
    } catch (e: any) {
      return { kind: null, reason: "expression not templatable: " + (e?.message ?? e) };
    }
  } else if (scene.equations.length || scene.derivation.length) {
    kind = "derivation";
  } else {
    kind = "card";
  }

  const covers = COVERS[kind];
  const action = scene.frames.find((f) => !covers.actions.has(f.action));
  if (action) return { kind: null, reason: kind + " template has no " + action.action + " beat" };
  const object = scene.objects.find((o) => !covers.objects.has(String(o.type)));
  if (object) return { kind: null, reason: kind + " template cannot draw " + object.type };
  if (kind === "derivation" && displayedSteps(scene).length > 8) return { kind: null, reason: "too many steps for one derivation" };
  return { kind };
}

// ---------------------------------------------------------------------------
// Python emission
// ---------------------------------------------------------------------------

/** A Python string literal (JSON escapes are valid Python escapes). */
const str = (s: string) => JSON.stringify(s);

/** A Python float literal for a finite number. */
function num(v: number): string {
  if (!Number.isFinite(v)) throw new Unsupported("non-finite value");
  return Number.isInteger(v) ? v.toFixed(1) : String(v);
}

/** A short decimal for display: 2.6667 -> "2.67", 2 -> "2". */
function fmt(v: number, digits = 2): string {
  const r = Number(v.toFixed(digits));
  return Object.is(r, -0) ? "0" : String(r);
}

const NP_FUNCS: Record<string, string> = {
  sin: "np.sin", cos: "np.cos", tan: "np.tan", arcsin: "np.arcsin", arccos: "np.arccos", arctan: "np.arctan",
  sinh: "np.sinh", cosh: "np.cosh", tanh: "np.tanh", exp: "np.exp", sqrt: "np.sqrt", abs: "np.abs",
  floor: "np.floor", ceil: "np.ceil", sign: "np.sign", ln: "np.log",
};

/**
 * An expression tree as a Python expression over numpy, matching
 * lib/math/evaluate.ts: division by zero and roots of negatives give inf/nan
 * (never an exception), which the plot helpers skip.
 */
export function py(node: Node, names: (sym: string) => string | null): string {
  const go = (n: Node): string => py(n, names);
  switch (node.k) {
    case "num":
      return num(node.v);
    case "sym": {
      const name = names(node.name);
      if (name) return name;
      if (node.name === "pi") return "math.pi";
      if (node.name === "e") return "math.e";
      throw new Unsupported("unknown name '" + node.name + "'");
    }
    case "neg":
      return "(-" + go(node.a) + ")";
    case "bin":
      if (node.op === "^") {
        // An odd root of a negative is real, as the evaluator has it: (-8)^(1/3) = -2.
        const k = constant(node.b);
        if (k !== null && k !== 0 && Number.isInteger(Math.round(1 / k)) && Math.abs(1 / k - Math.round(1 / k)) < 1e-9 && Math.round(1 / k) % 2 !== 0) {
          return "(np.sign(" + go(node.a) + ") * np.power(np.abs(" + go(node.a) + "), " + go(node.b) + "))";
        }
        return "np.power(" + go(node.a) + ", " + go(node.b) + ")";
      }
      if (node.op === "/") return "np.divide(" + go(node.a) + ", " + go(node.b) + ")";
      return "(" + go(node.a) + " " + node.op + " " + go(node.b) + ")";
    case "abs":
      return "np.abs(" + go(node.a) + ")";
    case "fn": {
      const args = node.args.map(go);
      if (NP_FUNCS[node.name]) return NP_FUNCS[node.name] + "(" + args[0] + ")";
      if (node.name === "log") return args.length > 1 ? "np.divide(np.log(" + args[0] + "), np.log(" + args[1] + "))" : "np.log(" + args[0] + ")";
      if (node.name === "sec") return "np.divide(1.0, np.cos(" + args[0] + "))";
      if (node.name === "csc") return "np.divide(1.0, np.sin(" + args[0] + "))";
      if (node.name === "cot") return "np.divide(1.0, np.tan(" + args[0] + "))";
      if (node.name === "min" || node.name === "max") {
        return args.reduce((acc, a) => "np." + (node.name === "min" ? "minimum" : "maximum") + "(" + acc + ", " + a + ")");
      }
      throw new Unsupported("function " + node.name);
    }
    case "apply": {
      // In plain syntax `k(x + 1)` is k times (x + 1), as the evaluator reads it.
      const name = names(node.name);
      if (!name || node.primes) throw new Unsupported("call of " + node.name);
      return "(" + name + " * " + go(node.arg) + ")";
    }
    default:
      throw new Unsupported(node.k + " is not templatable");
  }
}

/** The value of a subtree with no variables in it (an exponent such as 1/3), else null. */
function constant(node: Node): number | null {
  try {
    const v = evaluate(node, newEnv({}, {}, 10_000));
    return Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}

/** x stays x; every slider parameter becomes its default value, as a literal. */
function staticNames(scene: Scene) {
  const values = Object.fromEntries((scene.interactive?.params ?? []).map((p) => [p.name, p.value]));
  return (sym: string) => (sym === "x" ? "x" : sym in values ? num(values[sym]) : null);
}

/** Plain words for Text-based helpers (titles, captions, pills): no LaTeX markup. */
const UNICODE: Record<string, string> = {
  "\\to": "→", "\\rightarrow": "→", "\\infty": "∞", "\\pi": "π", "\\theta": "θ", "\\alpha": "α", "\\beta": "β",
  "\\gamma": "γ", "\\Delta": "Δ", "\\delta": "δ", "\\lambda": "λ", "\\mu": "μ", "\\sigma": "σ", "\\cdot": "·",
  "\\times": "×", "\\le": "≤", "\\leq": "≤", "\\ge": "≥", "\\geq": "≥", "\\neq": "≠", "\\approx": "≈",
  "\\sum": "Σ", "\\int": "∫", "\\sqrt": "√", "\\pm": "±",
};

export function plain(s: string): string {
  const side = (x: string) => (/^[\w.]+$/.test(x.trim()) ? x.trim() : "(" + x.trim() + ")");
  const text = s
    .replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, (_, a, b) => side(a) + "/" + side(b))
    .replace(/\\[A-Za-z]+/g, (m) => UNICODE[m] ?? "")
    .replace(/\^(?:\{(\d+)\}|(\d+))/g, (_, a, b) => [...(a ?? b)].map((d) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[Number(d)]).join(""))
    .replace(/[$\\{}_^]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length <= 140) return text;
  // Too long for the screen: stop at a word, never inside one.
  return text.slice(0, 139).replace(/\s+\S*$/, "") + "…";
}

// ---------------------------------------------------------------------------
// Layout per aspect: where the diagram, the equations and a readout go.
// ---------------------------------------------------------------------------

type Layout = {
  axes: { width: number; height: number; place: string };
  eq: [number, number];
  readout: [number, number];
  eqWidth: number;
  center: [number, number];
  centerWidth: number;
  plane: string;
  matrix: string;
};

const LAYOUTS: Record<RenderOptions["aspect"], Layout> = {
  "16:9": {
    axes: { width: 7.0, height: 5.0, place: ".to_edge(LEFT, buff=0.6).shift(DOWN * 0.1)" },
    eq: [3.9, 1.0], readout: [3.9, -0.9], eqWidth: 5.0, center: [0, 0.2], centerWidth: 9.5,
    plane: ".shift(LEFT * 2.5 + DOWN * 0.5)", matrix: ".to_corner(UR, buff=0.6)",
  },
  "9:16": {
    axes: { width: 6.6, height: 5.2, place: ".move_to(UP * 2.3)" },
    eq: [0, -1.9], readout: [0, -3.5], eqWidth: 6.6, center: [0, 0.4], centerWidth: 6.8,
    plane: ".shift(UP * 2.0)", matrix: ".move_to(DOWN * 3.6)",
  },
  "1:1": {
    axes: { width: 6.4, height: 4.2, place: ".move_to(UP * 1.3)" },
    eq: [0, -1.9], readout: [0, -3.0], eqWidth: 7.5, center: [0, 0.3], centerWidth: 8.0,
    plane: ".shift(UP * 0.6)", matrix: ".to_corner(UR, buff=0.5)",
  },
};

const point = ([x, y]: [number, number]) => "np.array([" + num(x) + ", " + num(y) + ", 0.0])";

/** A tick step of 1, 2, 2.5 or 5 times a power of ten, giving about `ticks` ticks. */
function niceStep(span: number, ticks = 5): number {
  const raw = Math.abs(span) / ticks || 1;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  return step;
}

/** For a range given as is: a step (1, 2, 2.5, 3 or 5 x 10^k) with ticks on both ends, 4-10 of them. */
function fittingStep(lo: number, hi: number): number {
  const mag = Math.pow(10, Math.floor(Math.log10((hi - lo) / 6 || 1)));
  // Rounder steps first; 3 only when nothing rounder lands on both ends.
  for (const m of [1, 2, 5, 10, 2.5, 20, 3, 30]) {
    const step = Number((m * mag).toPrecision(6));
    const ticks = (hi - lo) / step;
    const onGrid = (v: number) => Math.abs(v / step - Math.round(v / step)) < 1e-9;
    if (ticks >= 4 && ticks <= 10 && onGrid(lo) && onGrid(hi)) return step;
  }
  return niceStep(hi - lo, 6);
}

function niceRange(lo: number, hi: number, includeZero: boolean): [number, number, number] {
  if (includeZero) {
    lo = Math.min(lo, 0);
    hi = Math.max(hi, 0);
  }
  if (!(hi > lo)) {
    lo -= 1;
    hi += 1;
  }
  // Headroom, except past zero: a curve that starts on the axis keeps it as the edge.
  const pad = (hi - lo) * 0.08;
  const step = niceStep(hi - lo + 2 * pad);
  const bottom = lo === 0 ? 0 : Math.floor((lo - pad) / step) * step;
  const top = hi === 0 ? 0 : Math.ceil((hi + pad) / step) * step;
  return [bottom, top, step];
}

// ---------------------------------------------------------------------------
// Scene pieces
// ---------------------------------------------------------------------------

function notationDict(plan: Plan) {
  return "{" + plan.notation.map((n) => str(n.symbol) + ": " + str(n.color)).join(", ") + "}";
}

/**
 * "Branch on x_2" typed as maths comes out as an italic run of letters with no
 * spaces. Put runs of plain words into \\text{}; commands and their arguments stay.
 */
export function uprightWords(latex: string): string {
  if (/\\(text|mathrm|operatorname|begin|textbf)\b/.test(latex)) return latex;
  return latex.replace(/\\[A-Za-z]+|[A-Za-z]{3,}(?:\s+[A-Za-z]{2,})*\s*/g, (m) => (m.startsWith("\\") ? m : "\\text{" + m + "}"));
}

/** The derivation as displayed: a step starting "=" continues the first step's left side. */
export function displayedSteps(scene: Scene): { latex: string; why: string }[] {
  const steps = scene.derivation.length >= 2
    ? scene.derivation.map((d) => ({ latex: uprightWords(d.latex.trim()), why: d.why }))
    : scene.equations.map((e) => ({ latex: uprightWords(e.trim()), why: "" }));
  const first = steps[0]?.latex ?? "";
  const lhs = topLevelLhs(first);
  return steps.map((s, i) => {
    if (i === 0 || !s.latex.startsWith("=")) return s;
    return { latex: lhs ? lhs + " " + s.latex : s.latex.replace(/^=\s*/, ""), why: s.why };
  });
}

/** "f'(1) = \lim ..." -> "f'(1)"; null when the step has no top-level "=". */
function topLevelLhs(latex: string): string | null {
  let depth = 0;
  for (let i = 0; i < latex.length; i++) {
    const c = latex[i];
    if (c === "{") depth++;
    else if (c === "}") depth--;
    else if (c === "=" && depth === 0 && i > 0) return latex.slice(0, i).trim() || null;
  }
  return null;
}

const has = (scene: Scene, action: string) => scene.frames.some((f) => f.action === action);

function opening(plan: Plan, scene: Scene, first: boolean): string[] {
  // A picture starts at once: whatever beats the model listed next to it are not used.
  if (first && !scene.picture && has(scene, "TitleCard")) {
    const sub = scene.title && scene.title !== plan.title ? scene.title : null;
    return ["self.title_card(" + str(plain(plan.title)) + (sub ? ", " + str(plain(sub)) : "") + ")"];
  }
  return ["self.header(" + str(plain(scene.title || plan.title)) + ")"];
}

function closing(plan: Plan, scene: Scene): string[] {
  const out: string[] = [];
  const last = plan.scenes[plan.scenes.length - 1]?.id === scene.id;
  if (has(scene, "Outro") || (last && scene.picture && plan.insight)) out.push("self.outro(" + str(plain(plan.insight || forViewers(plan, scene))) + ")");
  else out.push("self.wait(1.0)");
  return out;
}

const caption = (scene: Scene) => (scene.narration.trim() ? ["self.caption(" + str(plain(scene.narration)) + ")"] : []);

function equationsBlock(scene: Scene, at: [number, number], width: number): string[] {
  const steps = displayedSteps(scene);
  if (!steps.length) return [];
  if (steps.length >= 2 && (scene.derivation.length >= 2 || has(scene, "Derive") || has(scene, "Morph") || has(scene, "Transform"))) {
    return [
      "result = self.derive_steps([",
      ...steps.map((s) => "    (" + str(s.latex) + ", " + str(plain(s.why)) + "),"),
      "], colors=NOTATION, at=" + point(at) + ", width=" + num(width) + ")",
      ...(has(scene, "Highlight") || has(scene, "Circumscribe") ? ["self.highlight(result, color=accent(2))"] : []),
    ];
  }
  // A few equations, no chain: shown together, one under another.
  return [
    "eqs = VGroup(" + steps.slice(0, 4).map((s) => "tex(" + str(s.latex) + ", NOTATION)").join(", ") + ").arrange(DOWN, buff=0.35)",
    "if eqs.width > " + num(width) + ":",
    "    eqs.scale_to_fit_width(" + num(width) + ")",
    "eqs.move_to(" + point(at) + ")",
    "self.reveal(*eqs)",
    ...(has(scene, "Highlight") || has(scene, "Circumscribe") ? ["self.highlight(eqs[-1], color=accent(2))"] : []),
  ];
}

// ---------------------------------------------------------------------------
// Bodies
// ---------------------------------------------------------------------------

/** A goal is often a note to whoever makes the video ("Introduce X using a recipe"). That is not for the class to read. */
const TO_THE_MAKER = /^(to )?(introduc|show|explain|demonstrat|illustrat|visuali[sz]|describ|defin|compar|highlight|display|present|understand|learn|teach|summari[sz]|reveal|establish|connect|recap|conclud|help|see|give|set|motivat|reinforc|clarif|wrap|provid|end|open|start)(e|es|s|ing|y|ies)?\b/i;
const forViewers = (plan: Plan, scene: Scene): string => (TO_THE_MAKER.test(scene.goal.trim()) ? scene.narration.trim() || plan.insight || scene.title || plan.title : scene.goal);

function cardBody(plan: Plan, scene: Scene, first: boolean): string[] {
  if ((first && has(scene, "TitleCard")) || has(scene, "Outro")) return caption(scene);
  const body = forViewers(plan, scene);
  return [
    "body = Text(" + str(plain(body)) + ", font_size=34, color=THEME.ink)",
    "self.fit(body, margin=1.2)",
    "self.reveal(body)",
    ...(body === scene.narration.trim() ? [] : caption(scene)),
    "self.wait(1.2)",
  ];
}

function derivationBody(scene: Scene, layout: Layout): string[] {
  return [...caption(scene), ...equationsBlock(scene, layout.center, layout.centerWidth)];
}

/** Axes that frame the curve over its x-range (or the spec's fixed y-range). */
function axesFor(scene: Scene, layout: Layout, extraY: number[] = []): string[] {
  const spec = scene.interactive!;
  const c = compileInteractive(spec);
  let ylo: number;
  let yhi: number;
  if (spec.y) {
    [ylo, yhi] = spec.y;
  } else {
    const ys: number[] = [...extraY];
    for (let i = 0; i <= 200; i++) {
      const y = c.f(spec.x[0] + ((spec.x[1] - spec.x[0]) * i) / 200, c.defaults);
      if (Number.isFinite(y)) ys.push(y);
    }
    // Clip runaway values (poles) to the bulk of the curve.
    ys.sort((a, b) => a - b);
    ylo = ys[Math.floor(ys.length * 0.02)];
    yhi = ys[Math.ceil(ys.length * 0.98) - 1];
  }
  // A fixed y-range in the spec is used as given; a fitted one gets headroom.
  const [y0, y1, ys] = spec.y
    ? [spec.y[0], spec.y[1], fittingStep(spec.y[0], spec.y[1])]
    : niceRange(ylo, yhi, ylo > 0 ? ylo < 0.35 * yhi : yhi < 0 ? yhi > 0.35 * ylo : true);
  const [x0, x1] = spec.x;
  const xs = fittingStep(x0, x1);
  return [
    "axes = plane_axes(x_range=(" + num(x0) + ", " + num(x1) + ", " + num(xs) + "), y_range=(" + num(y0) + ", " + num(y1) + ", " + num(ys) + "), " +
      "width=" + num(layout.axes.width) + ", height=" + num(layout.axes.height) + ", numbers=True)" + layout.axes.place,
    "self.play(Create(axes), run_time=1.0)",
  ];
}

function param(scene: Scene, expr: string) {
  return scene.interactive!.params.find((p) => p.name === expr.trim()) ?? null;
}

/** Sample `f` along a sweep; a sweep through a pole or a gap is skipped, not drawn. */
function finiteAlong(f: (x: number) => number, from: number, to: number) {
  for (let i = 0; i <= 60; i++) if (!Number.isFinite(f(from + ((to - from) * i) / 60))) return false;
  return true;
}

function graphBody(plan: Plan, scene: Scene, layout: Layout): string[] {
  const spec = scene.interactive!;
  const c = compileInteractive(spec);
  const f = (x: number) => c.f(x, c.defaults);
  const curve = py(parsePlain(spec.expr), staticNames(scene));
  const color = notationColor(plan, ["f", "y", "x"]) ?? "accent(0)";
  const lines: string[] = ["f = lambda x: " + curve];

  const a = spec.point ? c.value(spec.point, c.defaults) : NaN;
  const pointParam = spec.point ? param(scene, spec.point) : null;
  const hParam = spec.secant ? param(scene, spec.secant) : null;
  const extra = Number.isFinite(a) && Number.isFinite(f(a)) ? [f(a)] : [];
  lines.push(...axesFor(scene, layout, extra));
  lines.push("self.trace(axes, f, color=" + color + ", run_time=2.0)");
  lines.push(...caption(scene));

  const inRange = (x: number) => x >= spec.x[0] && x <= spec.x[1];
  if (spec.secant && Number.isFinite(a) && inRange(a)) {
    // h shrinks from its starting value toward (never to) zero: the secant swings into the tangent.
    let h0 = c.value(spec.secant, c.defaults);
    if (!(h0 > 0)) h0 = (spec.x[1] - spec.x[0]) / 4;
    h0 = Math.min(h0, 0.9 * (spec.x[1] - a));
    const hEnd = Math.max(hParam && hParam.min > 0 ? hParam.min : 0, h0 / 50, 1e-3);
    if (h0 > hEnd && finiteAlong(f, a + hEnd, a + h0)) {
      lines.push(
        "a = " + num(a),
        "h = ValueTracker(" + num(h0) + ")",
        "sec = secant_line(axes, f, a, h, color=accent(2))",
        "self.play(Create(sec[0]), pop_in(sec[1]), pop_in(sec[2]))",
        "quotient = tex(" + str("\\frac{f(" + fmt(a) + "+h)-f(" + fmt(a) + ")}{h} =") + ", NOTATION)",
        "value = live_value(lambda: (f(a + h.get_value()) - f(a)) / h.get_value(), color=accent(2))",
        "readout = VGroup(quotient, value).arrange(RIGHT, buff=0.25).move_to(" + point(layout.readout) + ")",
        "self.play(Write(quotient), FadeIn(value))",
        "self.play(h.animate.set_value(" + num(hEnd) + "), run_time=3.0, rate_func=rate_functions.ease_in_out_cubic)",
        "self.sweep(sec[0], color=accent(2))",
      );
    }
  } else if (spec.tangent && Number.isFinite(a) && inRange(a)) {
    // The point slides across the curve, its tangent and slope following.
    const lo = pointParam ? Math.max(pointParam.min, spec.x[0]) : spec.x[0];
    const hi = pointParam ? Math.min(pointParam.max, spec.x[1]) : spec.x[1];
    const to = a < (lo + hi) / 2 ? hi - 0.15 * (hi - lo) : lo + 0.15 * (hi - lo);
    lines.push(
      "x0 = ValueTracker(" + num(a) + ")",
      "tan = live_tangent(axes, f, x0, color=accent(2))",
      "value = live_value(lambda: slope(f, x0.get_value()), color=accent(2))",
      "readout = VGroup(tex(r\"\\text{slope} =\"), value).arrange(RIGHT, buff=0.25).move_to(" + point(layout.readout) + ")",
      "self.play(FadeIn(tan), FadeIn(readout))",
    );
    if (finiteAlong(f, a, to)) {
      lines.push("self.play(x0.animate.set_value(" + num(to) + "), run_time=3.0, rate_func=rate_functions.ease_in_out_sine)");
    }
  } else if (Number.isFinite(a) && inRange(a) && Number.isFinite(f(a))) {
    lines.push(
      "dot = GlowDot(axes.c2p(" + num(a) + ", f(" + num(a) + ")), color=accent(2))",
      "self.play(pop_in(dot))",
    );
  } else {
    // No point to follow: sweep the first parameter and let the curve reshape.
    const p = spec.params[0];
    if (p) {
      const to = p.value < (p.min + p.max) / 2 ? p.max : p.min;
      const live = py(parsePlain(spec.expr), (s) => (s === "x" ? "x" : s === p.name ? "k.get_value()" : spec.params.some((q) => q.name === s) ? num(c.defaults[s]) : null));
      const ok = [p.value, to].every((v) => {
        const vals = { ...c.defaults, [p.name]: v };
        let finite = 0;
        for (let i = 0; i <= 40; i++) if (Number.isFinite(c.f(spec.x[0] + ((spec.x[1] - spec.x[0]) * i) / 40, vals))) finite++;
        return finite > 20;
      });
      if (ok) {
        lines.push(
          "k = ValueTracker(" + num(p.value) + ")",
          "curve = live_plot(axes, lambda x: " + live + ", color=accent(2))",
          "value = live_number(k, color=accent(2))",
          "readout = VGroup(tex(" + str(p.name + " =") + "), value).arrange(RIGHT, buff=0.25).move_to(" + point(layout.readout) + ")",
          "self.play(FadeIn(curve), FadeIn(readout))",
          "self.play(k.animate.set_value(" + num(to) + "), run_time=3.0, rate_func=rate_functions.ease_in_out_sine)",
        );
      }
    }
  }
  lines.push(...equationsBlock(scene, layout.eq, layout.eqWidth));
  return lines;
}

function riemannBody(plan: Plan, scene: Scene, layout: Layout): string[] {
  const spec = scene.interactive!;
  const c = compileInteractive(spec);
  const f = (x: number) => c.f(x, c.defaults);
  const A = c.value(spec.bounds![0], c.defaults);
  const B = c.value(spec.bounds![1], c.defaults);
  const nParam = param(scene, spec.n);
  const lo = Math.max(1, Math.round(nParam ? nParam.min : c.value(spec.n, c.defaults)));
  const hi = Math.min(64, Math.round(nParam ? nParam.max : c.value(spec.n, c.defaults)));
  const ns: number[] = [];
  for (let n = Math.max(lo, 2); n <= Math.min(hi, 32); n *= 2) ns.push(n);
  if (!ns.length) ns.push(Math.max(1, Math.min(hi, 8)));
  const last = ns[ns.length - 1];
  const area = simpsonIntegral(f, A, B);
  const sum = riemannSum(f, A, B, last);
  if (!Number.isFinite(area) || !Number.isFinite(sum)) throw new Unsupported("the area does not evaluate");

  return [
    "f = lambda x: " + py(parsePlain(spec.expr), staticNames(scene)),
    ...axesFor(scene, layout),
    "self.trace(axes, f, color=" + (notationColor(plan, ["f", "y"]) ?? "accent(0)") + ", run_time=1.6)",
    ...caption(scene),
    "rects = self.refine(axes, f, " + num(A) + ", " + num(B) + ", ns=(" + ns.join(", ") + (ns.length === 1 ? "," : "") + "))",
    // Both numbers computed from the scene's own f (lib/math), shown to two decimals.
    "readout = VGroup(tex(" + str("S_{" + last + "} = " + fmt(sum)) + "), tex(" + str("\\text{area} \\approx " + fmt(area)) + ")).arrange(DOWN, buff=0.3).move_to(" + point(layout.readout) + ")",
    "self.reveal(*readout)",
    ...equationsBlock(scene, layout.eq, layout.eqWidth),
  ];
}

function matrixBody(scene: Scene, layout: Layout): string[] {
  const spec = scene.interactive!;
  const c = compileInteractive(spec);
  const [a, b, cc, d] = spec.matrix!.map((e) => c.value(e, c.defaults));
  const entry = (v: number) => (Number.isInteger(v) ? String(v) : fmt(v));
  const det = a * d - b * cc;
  return [
    "M = [[" + entry(a) + ", " + entry(b) + "], [" + entry(cc) + ", " + entry(d) + "]]",
    "plane = grid_plane(x_range=(-10, 10, 1), y_range=(-8, 8, 1))" + layout.plane,
    "self.play(Create(plane), run_time=1.2)",
    "square = Polygon(plane.c2p(0, 0), plane.c2p(1, 0), plane.c2p(1, 1), plane.c2p(0, 1), stroke_width=2, color=accent(0)).set_fill(accent(0), opacity=0.35)",
    "ij = basis_vectors(plane)",
    "self.play(FadeIn(square), *[GrowArrow(g[0]) for g in ij], *[FadeIn(g[1]) for g in ij])",
    "mat = Matrix(M).scale(0.8)" + layout.matrix,
    "mat.add_background_rectangle(color=THEME.background, opacity=0.85, buff=0.15)",
    "self.play(Write(mat))",
    ...caption(scene),
    "self.apply_matrix(M, plane, square, *ij)",
    // The determinant, computed here from the same entries: the unit square's new area.
    "det = tex(" + str("\\det M = " + fmt(det)) + ").next_to(mat, DOWN, buff=0.4)",
    "det.add_background_rectangle(color=THEME.background, opacity=0.85, buff=0.12)",
    "self.play(Write(det))",
    "self.sweep(square, color=accent(0))",
  ];
}

/** A Python list literal of floats. */
const floats = (vs: number[]) => "[" + vs.map((v) => num(Number(v.toPrecision(6)))).join(", ") + "]";

function descentBody(plan: Plan, scene: Scene, layout: Layout): string[] {
  const spec = scene.interactive!;
  const c = compileInteractive(spec);
  const d = runDescent(c, c.defaults);
  if (!d) throw new Unsupported("descent does not evaluate");
  const rate = c.value(spec.rate, c.defaults);
  // Only the steps that stay inside the axes are drawn; the readout says what happened after.
  const yr = spec.y;
  const inside = (i: number) => d.xs[i] >= spec.x[0] && d.xs[i] <= spec.x[1] && (!yr || (d.ys[i] >= yr[0] && d.ys[i] <= yr[1]));
  let shown = 1;
  while (shown < Math.min(d.xs.length, 14) && inside(shown)) shown++;
  const xs = d.xs.slice(0, shown);
  const verdict = d.outcome === "converged" ? "converges" : d.outcome === "diverged" ? "diverges" : d.outcome === "oscillating" ? "oscillates" : "still approaching";
  // Shorter axes, raised: the caption sits under them instead of across the tick labels.
  const raised: Layout = { ...layout, axes: { ...layout.axes, height: layout.axes.height - 0.9, place: layout.axes.place + ".shift(UP * 0.45)" } };
  return [
    "f = lambda x: " + py(parsePlain(spec.expr), staticNames(scene)),
    ...axesFor(scene, raised, xs.map((x) => c.f(x, c.defaults))),
    "self.trace(axes, f, color=" + (notationColor(plan, ["f", "L", "y"]) ?? "accent(0)") + ", run_time=1.6)",
    ...caption(scene),
    // Iterates computed by lib/sim.ts (descend), the same numbers the lab shows.
    "XS = " + floats(xs),
    "dot = GlowDot(axes.c2p(XS[0], f(XS[0])), color=accent(2))",
    "self.play(pop_in(dot))",
    "rule = tex(" + str("x_{k+1} = x_k - \\eta\\, f'(x_k)") + ", NOTATION).move_to(" + point(layout.eq) + ")",
    "self.play(Write(rule))",
    "for k in range(1, len(XS)):",
    "    step = Arrow(axes.c2p(XS[k - 1], f(XS[k - 1])), axes.c2p(XS[k], f(XS[k])), buff=0.05, stroke_width=3, color=accent(1), max_tip_length_to_length_ratio=0.2)",
    "    self.play(GrowArrow(step), dot.animate.move_to(axes.c2p(XS[k], f(XS[k]))), run_time=0.5 if k < 6 else 0.3)",
    "readout = VGroup(tex(" + str("\\eta = " + fmt(rate, 3)) + "), pill(" + str(verdict) + ", color=" + (d.outcome === "converged" ? "accent(3)" : "accent(2)") + ")).arrange(DOWN, buff=0.3).move_to(" + point(layout.readout) + ")",
    "self.reveal(*readout)",
  ];
}

function sortBody(scene: Scene, layout: Layout): string[] {
  const spec = scene.interactive!;
  const t = runSort(spec);
  // Every swap and write is shown; compares are thinned so the scene stays under ~70 steps.
  const moves = t.frames.filter((f) => f.op !== "compare").length;
  const budget = Math.max(0, 70 - moves);
  const compares = t.frames.filter((f) => f.op === "compare").length;
  const keepEvery = budget === 0 ? Infinity : Math.max(1, Math.ceil(compares / budget));
  let ci = 0;
  const frames = t.frames.filter((f) => f.op !== "compare" || ci++ % keepEvery === 0);
  const at = point([layout.center[0], layout.center[1] - 0.2]);
  const big = sortComplexity(spec.algorithm as SortAlgorithm, spec.values.length);
  return [
    ...caption(scene),
    // Frames computed by lib/sim.ts (sortTrace): (values, active indices, final indices).
    "FRAMES = [",
    ...frames.map((f) => "    (" + floats(f.values) + ", [" + f.active.join(", ") + "], [" + f.sorted.join(", ") + "]),"),
    "]",
    "bars = bar_row(FRAMES[0][0], center=" + at + ")",
    "self.play(LaggedStart(*[FadeIn(b, shift=UP * 0.2) for b in bars], lag_ratio=0.06), run_time=1.2)",
    "for values, active, done in FRAMES[1:]:",
    "    self.play(Transform(bars, bar_row(values, active=active, done=done, center=" + at + ")), run_time=0.22)",
    // The count lands where the caption was.
    ...(scene.narration.trim() ? ["self.clear_caption()"] : []),
    "summary = Text(" + str(t.comparisons + " comparisons · " + big.big) + ", font_size=28, color=THEME.ink).next_to(bars, DOWN, buff=0.6)",
    "self.play(FadeIn(summary))",
  ];
}

function searchBody(scene: Scene, layout: Layout): string[] {
  const spec = scene.interactive!;
  const t = runSearch(spec);
  const pos = circleLayout(spec.nodes);
  const hops = depths(t);
  const visits = t.frames.filter((f) => f.note.startsWith("visit "));
  const kind = spec.algorithm === "bfs" ? "queue" : "stack";
  return [
    ...caption(scene),
    "POS = {" + spec.nodes.map((n) => str(n) + ": (" + num(pos[n][0]) + ", " + num(pos[n][1]) + ")").join(", ") + "}",
    "EDGES = [" + spec.edges.map(([u, v]) => "(" + str(u) + ", " + str(v) + ")").join(", ") + "]",
    // Visit order and frontier computed by lib/sim.ts (search), as the lab steps through it.
    "VISITS = [",
    ...visits.map((f) => "    (" + str(f.current!) + ", " + (f.edge ? "(" + str(f.edge[0]) + ", " + str(f.edge[1]) + ")" : "None") + ", " + str(f.frontier.join(" ")) + "),"),
    "]",
    "nodes, lines = graph_view(POS, EDGES, scale=2.3, center=" + point(layout.center) + ")",
    "self.play(*[Create(l) for l in lines.values()], *[FadeIn(n) for n in nodes.values()], run_time=1.2)",
    // The bottom line becomes the queue / stack readout: the caption makes room for it.
    ...(scene.narration.trim() ? ["self.wait(1.2)", "self.clear_caption()"] : []),
    "front = Text(" + str(kind + ": " + spec.source) + ", font_size=26, color=THEME.muted).to_edge(DOWN, buff=0.6)",
    "self.play(FadeIn(front))",
    "for k, (name, edge, waiting) in enumerate(VISITS):",
    "    anims = [nodes[name][0].animate.set_fill(accent(1), opacity=0.85)]",
    "    if edge is not None:",
    "        line = lines.get(edge) or lines.get((edge[1], edge[0]))",
    "        if line is not None:",
    "            anims.append(line.animate.set_color(accent(1)).set_stroke(width=6))",
    "    anims.append(FadeIn(Text(str(k + 1), font_size=20, color=accent(1)).next_to(nodes[name], UR, buff=0.02)))",
    "    label = " + str(kind + ": ") + " + (waiting or " + str("empty") + ")",
    "    anims.append(Transform(front, Text(label, font_size=26, color=THEME.muted).to_edge(DOWN, buff=0.6)))",
    "    self.play(*anims, run_time=0.7)",
    "order = Text(" + str(t.order.join(" → ")) + ", font_size=28, color=THEME.ink).to_edge(DOWN, buff=0.6)",
    "self.play(Transform(front, order))",
    ...(spec.algorithm === "bfs"
      ? [
          "note = Text(" + str("fewest hops from " + spec.source + ": " + t.order.map((n) => n + " " + hops[n]).join(", ")) + ", font_size=22, color=THEME.muted).next_to(front, UP, buff=0.3)",
          "self.play(FadeIn(note))",
        ]
      : []),
  ];
}

function pictureBody(scene: Scene): string[] {
  const v = validatePicture(scene.picture!, plain(scene.narration));
  if (!v.ok) throw new Unsupported(v.reason);
  // Imported here, not in the header, so the class can sit in a file a model wrote the top of.
  return ["import " + v.module, v.module + "." + v.call];
}

function notationColor(plan: Plan, symbols: string[]) {
  for (const s of symbols) {
    const n = plan.notation.find((x) => x.symbol === s);
    if (n) return str(n.color);
  }
  return null;
}

/** The file header a templated file needs: imports and the theme. */
export function templateHeader(plan: Plan): string {
  return [
    "from manim import *",
    "from motionkit import *",
    "import numpy as np",
    "import math",
    "",
    "set_theme(background=" + str(plan.style.background) + ", palette=[" + plan.style.palette.map(str).join(", ") + "])",
    "",
    "",
  ].join("\n");
}

/**
 * The scene's class, compiled from its spec, or null when no template covers
 * it (the caller asks the model instead). Self-contained: it relies on the
 * imports and set_theme only, so it can sit in any file with that header.
 */
export function compileScene(plan: Plan, scene: Scene, options: RenderOptions): { code: string; kind: TemplateKind } | null {
  const which = templateFor(scene);
  if (!which.kind) return null;
  const layout = LAYOUTS[options.aspect];
  const first = plan.scenes[0]?.id === scene.id;
  let body: string[];
  try {
    body =
      which.kind === "picture" ? pictureBody(scene)
      : which.kind === "card" ? cardBody(plan, scene, first)
      : which.kind === "derivation" ? derivationBody(scene, layout)
      : which.kind === "graph" ? graphBody(plan, scene, layout)
      : which.kind === "riemann" ? riemannBody(plan, scene, layout)
      : which.kind === "descent" ? descentBody(plan, scene, layout)
      : which.kind === "sort" ? sortBody(scene, layout)
      : which.kind === "search" ? searchBody(scene, layout)
      : matrixBody(scene, layout);
  } catch (e) {
    if (e instanceof Unsupported) return null;
    throw e;
  }
  const lines = [
    "NOTATION = " + notationDict(plan),
    ...opening(plan, scene, first),
    ...body,
    ...closing(plan, scene),
  ];
  const code = [
    "class Scene" + scene.id + "(StudioScene):",
    "    # Compiled from the storyboard by the " + which.kind + " template (lib/templates.ts).",
    "    def construct(self):",
    ...lines.map((l) => "        " + l.replace(/\n/g, "\n        ")),
    "",
    "",
    "",
  ].join("\n");
  return { code, kind: which.kind };
}
