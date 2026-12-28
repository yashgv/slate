/**
 * Math Checks: deterministic tests of a lesson's mathematics, run before a
 * lesson is called ready and shown to the learner as they are.
 *
 * Every check ends in one of four states, and the wording never claims more
 * than the method shows:
 *   passed     the test ran and the statement held (numerically, at N points)
 *   warning    something looks off but may be intended (e.g. not an identity)
 *   failed     the test ran and the statement is false, or the output is broken
 *   unchecked  the checker cannot test it (notation it does not evaluate,
 *              implications, inequalities); never silently counted as passed
 */
import { CONSTANTS, close, evaluate, freeVars, hashString, newEnv, rng, usesCalculus, usesLog, type FnDef } from "./evaluate";
import { parseLatex, Unsupported, type Node, type Statement } from "./parse";
import { deriveInteractive, validateInteractive } from "../interactive";
import { validatePicture } from "../pictures";
import type { DerivationStep, Plan, Scene } from "../schema";

export type CheckStatus = "passed" | "warning" | "failed" | "unchecked";
export type CheckKind = "notation" | "algebra" | "derivation" | "domain" | "interactive" | "picture" | "correspondence" | "render" | "structure";

export type MathCheck = {
  id: string;
  /** null = the whole lesson. */
  sceneId: number | null;
  kind: CheckKind;
  status: CheckStatus;
  title: string;
  detail?: string;
  latex?: string;
};

export type CheckSummary = Record<CheckStatus, number>;

export function summarize(checks: MathCheck[]): CheckSummary {
  const s: CheckSummary = { passed: 0, warning: 0, failed: 0, unchecked: 0 };
  for (const c of checks) s[c.status]++;
  return s;
}

type Verdict = { status: CheckStatus; detail: string };

const INTEGER_NAMES = new Set(["n", "k", "m", "N", "j"]);
const SAMPLES = 16;
const MIN_VALID = 6;

export function fmt(v: number): string {
  if (!Number.isFinite(v)) return String(v);
  if (Number.isInteger(v) && Math.abs(v) < 1e9) return String(v);
  const r = Number(v.toPrecision(6));
  return String(r);
}

function reason(e: unknown): string {
  const msg = e instanceof Unsupported ? e.message : String((e as any)?.message ?? e);
  return msg.replace(/^unknown symbol /, "the symbol ") ;
}

function evalSafe(node: Node, vars: Record<string, number>, fns: Record<string, FnDef>, logBase?: number) {
  const env = newEnv(vars, fns);
  env.logBase = logBase;
  return evaluate(node, env);
}

/**
 * Compare two sides. `strict`: the author claims these are equal as
 * expressions (a derivation step), so a mismatch is a failure. Otherwise a
 * mismatch with free variables may just be an equation to solve.
 */
export function compareSides(
  a: Node,
  b: Node,
  fns: Record<string, FnDef>,
  opts: { strict: boolean; approx?: boolean; known?: Record<string, number> },
): Verdict {
  const vars = new Set([...freeVars(a, fns), ...freeVars(b, fns)]);
  vars.delete("__previous__");
  const tol = opts.approx ? 2e-2 : usesCalculus(a) || usesCalculus(b) ? 2e-3 : 1e-7;
  const bases = usesLog(a) || usesLog(b) ? [undefined, 10] : [undefined];
  if ([...vars].includes("i")) return { status: "unchecked", detail: "uses i (complex numbers), which the checker does not evaluate." };

  try {
    if (vars.size === 0) {
      for (const base of bases) {
        const x = evalSafe(a, {}, fns, base);
        const y = evalSafe(b, {}, fns, base);
        if (!Number.isFinite(x) || !Number.isFinite(y)) {
          return { status: "unchecked", detail: "could not evaluate a finite value for both sides." };
        }
        if (close(x, y, tol)) {
          return { status: "passed", detail: "both sides evaluate to " + fmt(y) + (opts.approx ? " (to within 2%)" : "") + "." };
        }
        if (base === bases[bases.length - 1]) {
          return { status: "failed", detail: "the left side evaluates to " + fmt(x) + " but the right side to " + fmt(y) + "." };
        }
      }
    }

    const names = [...vars].sort();
    let counter: string | null = null;
    for (const base of bases) {
      const rand = rng(hashString(names.join(",") + JSON.stringify(a) + JSON.stringify(b)));
      let valid = 0;
      let wrong = 0;
      counter = null;
      for (let s = 0; s < SAMPLES * 2 && valid < SAMPLES; s++) {
        const point: Record<string, number> = {};
        for (const v of names) {
          point[v] = INTEGER_NAMES.has(v) ? 1 + Math.floor(rand() * 8) : 0.3 + rand() * 2.4;
        }
        const x = evalSafe(a, point, fns, base);
        const y = evalSafe(b, point, fns, base);
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        valid++;
        if (!close(x, y, tol)) {
          wrong++;
          counter ??= names.map((v) => v + " = " + fmt(point[v])).join(", ") + ": " + fmt(x) + " vs " + fmt(y);
        }
      }
      if (valid < MIN_VALID) {
        return { status: "unchecked", detail: "too few sample points where both sides are defined." };
      }
      if (wrong === 0) {
        return {
          status: "passed",
          detail: "the two sides agree at " + valid + " random values of " + names.join(", ") + " (a numerical test, not a proof).",
        };
      }
    }

    // Not an identity. With the solution known, test the equation there.
    const known = opts.known ?? {};
    if (names.every((v) => v in known)) {
      const x = evalSafe(a, known, fns);
      const y = evalSafe(b, known, fns);
      const at = names.map((v) => v + " = " + fmt(known[v])).join(", ");
      if (Number.isFinite(x) && Number.isFinite(y)) {
        return close(x, y, tol)
          ? { status: "passed", detail: "holds at " + at + "." }
          : { status: "failed", detail: "does not hold at " + at + ": " + fmt(x) + " vs " + fmt(y) + "." };
      }
    }
    if (opts.strict) return { status: "failed", detail: "the two steps differ, e.g. at " + counter + "." };
    return {
      status: "warning",
      detail: "not an identity: the sides differ, e.g. at " + counter + ". Fine if this is an equation to solve.",
    };
  } catch (e) {
    return { status: "unchecked", detail: "uses " + reason(e) + ", which the checker does not evaluate." };
  }
}

// ---------------------------------------------------------------------------
// Notation
// ---------------------------------------------------------------------------

/** Slips MathTex would not render as written. The renderer repairs most, but the formula then differs. */
export function lintLatex(latex: string): string[] {
  const issues: string[] = [];
  let depth = 0;
  for (let i = 0; i < latex.length; i++) {
    if (latex[i] === "\\") {
      i++;
      continue;
    }
    if (latex[i] === "{") depth++;
    if (latex[i] === "}" && --depth < 0) break;
  }
  if (depth !== 0) issues.push("unbalanced braces");
  const lefts = (latex.match(/\\left\b/g) ?? []).length;
  const rights = (latex.match(/\\right\b/g) ?? []).length;
  if (lefts !== rights) issues.push("\\left and \\right do not pair up");
  if (/[^\x00-\x7f]/.test(latex)) issues.push("unicode characters (write \\pi, \\le, ^2 instead)");
  if (/\\begin\{/.test(latex)) issues.push("a \\begin environment, which MathTex does not take here");
  if (latex.length > 90) issues.push("very long for one line on screen");
  return issues;
}

// ---------------------------------------------------------------------------
// Statements
// ---------------------------------------------------------------------------

function isLoneSymbol(n: Node) {
  return n.k === "sym" && !(n.name in CONSTANTS);
}

/** `f(x) = ...` with f a single letter (or Greek) and x a variable. */
function asDefinition(st: Statement): { name: string; def: FnDef; rest: Node[] } | null {
  const [lhs, rhs] = st.sides;
  if (st.rels[0] !== "=" || !rhs || lhs.k !== "apply" || lhs.primes || lhs.arg.k !== "sym") return null;
  if (!/^[A-Za-z]$/.test(lhs.name) && !["phi", "psi", "gamma", "varphi"].includes(lhs.name)) return null;
  return { name: lhs.name, def: { param: lhs.arg.name, body: rhs }, rest: st.sides.slice(1) };
}

type Ctx = {
  fns: Record<string, FnDef>;
  out: MathCheck[];
  sceneId: number | null;
  seq: { n: number };
};

function push(ctx: Ctx, c: Omit<MathCheck, "id" | "sceneId">) {
  ctx.out.push({ ...c, id: (ctx.sceneId ?? "L") + "-" + ++ctx.seq.n, sceneId: ctx.sceneId });
}

function parse(latex: string): Statement | Unsupported {
  try {
    return parseLatex(latex);
  } catch (e) {
    return e instanceof Unsupported ? e : new Unsupported(String(e));
  }
}

/** Check every `=` (and `\approx`) inside one displayed equation. */
function checkEquation(latex: string, ctx: Ctx, title: string) {
  const st = parse(latex);
  if (st instanceof Unsupported) {
    // Only claims are worth reporting; a bare expression we cannot read is not one.
    if (/=|\\approx/.test(latex)) {
      push(ctx, { kind: "algebra", status: "unchecked", title, latex, detail: "uses " + reason(st) + ", which the checker does not evaluate." });
    }
    return;
  }
  const def = asDefinition(st);
  if (def) {
    ctx.fns[def.name] = def.def;
    st.sides = def.rest;
    st.rels = st.rels.slice(1);
  }
  for (let i = 0; i < st.rels.length; i++) {
    const rel = st.rels[i];
    const a = st.sides[i];
    const b = st.sides[i + 1];
    if (a.k === "sym" && a.name === "__previous__") continue;
    if (rel !== "=" && rel !== "approx" && rel !== "equiv") {
      if (rel === "<" || rel === ">" || rel === "le" || rel === "ge") {
        push(ctx, { kind: "algebra", status: "unchecked", title, latex, detail: "inequalities are not checked." });
      }
      continue;
    }
    // y = 2x + 1, A = \pi r^2: a definition, not a claim.
    if (st.rels.length === 1 && (isLoneSymbol(a) || isLoneSymbol(b))) continue;
    const v = compareSides(a, b, ctx.fns, { strict: false, approx: rel === "approx" });
    push(ctx, { kind: "algebra", status: v.status, title, latex, detail: v.detail });
  }
}

type StepKind = "expr" | "chain" | "equation";

function stepKind(st: Statement): StepKind {
  if (st.sides[0].k === "sym" && st.sides[0].name === "__previous__") return "chain";
  return st.rels.some((r) => r === "=") ? "equation" : "expr";
}

const LIMIT_IN_TEXT = /\\lim_\{\s*\\?([A-Za-z]+)\s*\\to\s*([^}]+)\}|\b([a-z])\s*(?:\\to|→|->|approaches|tends to|goes to)\s*(0|\\infty|∞|infinity|-?\d+(?:\.\d+)?)/;

/** Read "h -> 0" from a step or its reason. */
function limitOf(text: string): { v: string; to: number } | null {
  const m = text.match(LIMIT_IN_TEXT);
  if (!m) return null;
  const v = m[1] ?? m[3];
  const raw = (m[2] ?? m[4]).trim();
  const to = /infty|∞|infinity/.test(raw) ? Infinity : Number(raw);
  return Number.isFinite(to) || to === Infinity ? { v, to } : null;
}

/**
 * The derivation as a chain of claims: each step against the one before it,
 * by its relation. Steps that are whole equations (2x + 3 = 7 -> 2x = 4 ->
 * x = 2) are checked by substituting the final solution into every step.
 */
function checkDerivation(steps: DerivationStep[], ctx: Ctx) {
  const parsed = steps.map((s) => ({ step: s, st: parse(s.latex) }));

  // A final "x = 2" (or any lone symbol = constant) is a solution to test against.
  const known: Record<string, number> = {};
  for (const { st } of parsed) {
    if (st instanceof Unsupported || st.sides.length !== 2 || st.rels[0] !== "=") continue;
    const [l, r] = st.sides;
    try {
      if (isLoneSymbol(l) && freeVars(r, ctx.fns).size === 0) known[(l as any).name] = evalSafe(r, {}, ctx.fns);
    } catch {
      /* not a solution statement */
    }
  }

  let prev: { st: Statement; kind: StepKind } | null = null;
  parsed.forEach(({ step, st }, i) => {
    const title = "Step " + (i + 1) + (step.why ? ": " + step.why : "");
    if (st instanceof Unsupported) {
      if (i > 0) {
        push(ctx, {
          kind: "derivation", status: "unchecked", title, latex: step.latex,
          detail: "uses " + reason(st) + ", which the checker does not evaluate.",
        });
      }
      prev = null;
      return;
    }
    const kind = stepKind(st);
    const def = asDefinition(st);
    if (def && (step.relation === "define" || step.relation === "start")) ctx.fns[def.name] = def.def;

    // Claims inside the step itself ("a = b = c"). Not strict: "x^2 - 4 = 0"
    // inside a step is an equation, so only a constant mismatch or a known
    // solution that does not fit counts as a failure.
    for (let k = 0; k < st.rels.length; k++) {
      if (st.rels[k] !== "=" && st.rels[k] !== "approx") continue;
      const a = st.sides[k];
      const b = st.sides[k + 1];
      if (a.k === "sym" && a.name === "__previous__") continue;
      if (k === 0 && def) continue;
      if (st.rels.length === 1 && (isLoneSymbol(a) || isLoneSymbol(b))) continue;
      const v = compareSides(a, b, ctx.fns, { strict: false, approx: st.rels[k] === "approx", known });
      push(ctx, { kind: "derivation", status: v.status, title, latex: step.latex, detail: v.detail });
    }

    if (i === 0 || step.relation === "start" || step.relation === "define") {
      prev = { st, kind };
      return;
    }
    const p = prev as { st: Statement; kind: StepKind } | null;
    if (!p) {
      push(ctx, { kind: "derivation", status: "unchecked", title, latex: step.latex, detail: "the previous step could not be read." });
      prev = { st, kind };
      return;
    }

    const last = p.st.sides[p.st.sides.length - 1];
    const first = kind === "chain" ? st.sides[1] : st.sides[0];

    if (step.relation === "implies" || (kind === "equation" && p.kind === "equation")) {
      // Equation to equation: does the known solution satisfy both?
      const sides = st.sides;
      const isSolution = sides.length === 2 && isLoneSymbol(sides[0]) && (sides[0] as { name: string }).name in known;
      if (isSolution) {
        // The solution itself is the test value: the steps above were checked against it.
      } else if (kind === "equation" && sides.length === 2 && Object.keys(known).length) {
        const v = compareSides(sides[0], sides[1], ctx.fns, { strict: false, known });
        const solved = v.status === "passed" && v.detail.startsWith("holds at");
        push(ctx, {
          kind: "derivation",
          status: solved || v.status === "failed" ? v.status : "unchecked",
          title,
          latex: step.latex,
          detail: solved || v.status === "failed" ? "the solution " + v.detail.replace(/^holds at /, "") : "implications are not checked.",
        });
      } else {
        push(ctx, { kind: "derivation", status: "unchecked", title, latex: step.latex, detail: "implications between statements are not checked." });
      }
    } else if (step.relation === "limit") {
      const lim = limitOf(step.latex) ?? limitOf(steps[i - 1].latex) ?? limitOf(step.why);
      if (!lim) {
        push(ctx, { kind: "derivation", status: "unchecked", title, latex: step.latex, detail: "the limit variable is not stated." });
      } else {
        const limNode: Node = { k: "lim", body: last, v: lim.v, to: { k: "num", v: lim.to } };
        const v = compareSides(limNode, first, ctx.fns, { strict: true });
        push(ctx, {
          kind: "derivation", status: v.status, title, latex: step.latex,
          detail: (v.status === "passed" ? "as " + lim.v + " → " + (lim.to === Infinity ? "∞" : lim.to) + ", " : "") + v.detail,
        });
      }
    } else if (kind === "equation" && p.kind !== "equation") {
      push(ctx, { kind: "derivation", status: "unchecked", title, latex: step.latex, detail: "an equation following an expression is not checked." });
    } else {
      const v = compareSides(last, first, ctx.fns, { strict: true, approx: step.relation === "approx", known });
      push(ctx, { kind: "derivation", status: v.status, title, latex: step.latex, detail: v.detail });
    }
    prev = { st, kind };
  });
}

// ---------------------------------------------------------------------------
// Objects: graphs over their stated interval
// ---------------------------------------------------------------------------

const GRAPH = /^\s*(?:y|([A-Za-z])\(\s*x\s*\))\s*=\s*(.+?)\s*,?\s*(?:on|for|over|x\s*(?:in|\\in|∈))\s*\[\s*([^,\]]+)\s*,\s*([^\]]+)\]/;

function checkObjects(scene: Scene, ctx: Ctx) {
  for (const o of scene.objects) {
    const m = o.content.match(GRAPH);
    if (!m) continue;
    try {
      const body = parseLatex(m[2].replace(/π/g, "\\pi"));
      const lo = evaluate(parseLatex(m[3].replace(/π/g, "\\pi")).sides[0], newEnv());
      const hi = evaluate(parseLatex(m[4].replace(/π/g, "\\pi")).sides[0], newEnv());
      if (body.sides.length !== 1 || !(lo < hi)) continue;
      const expr = body.sides[0];
      if ([...freeVars(expr, ctx.fns)].some((v) => v !== "x")) continue;
      if (m[1]) ctx.fns[m[1]] = { param: "x", body: expr };
      let bad = 0;
      const n = 200;
      for (let i = 0; i <= n; i++) {
        const y = evalSafe(expr, { x: lo + ((hi - lo) * i) / n }, ctx.fns);
        if (!Number.isFinite(y)) bad++;
      }
      const title = "Plotted curve on [" + fmt(lo) + ", " + fmt(hi) + "]";
      if (bad === 0) {
        push(ctx, { kind: "domain", status: "passed", title, latex: m[2], detail: "defined and finite across the whole interval." });
      } else {
        push(ctx, {
          kind: "domain",
          status: bad > n * 0.05 ? "warning" : "passed",
          title,
          latex: m[2],
          detail:
            bad > n * 0.05
              ? "undefined at " + Math.round((bad / (n + 1)) * 100) + "% of the interval; the plot will have gaps."
              : "defined across the interval except at isolated points (a pole or endpoint).",
        });
      }
    } catch {
      /* free-text content; nothing to check */
    }
  }
}

// ---------------------------------------------------------------------------
// Plan
// ---------------------------------------------------------------------------

function checkScene(scene: Scene, fns: Record<string, FnDef>): MathCheck[] {
  const ctx: Ctx = { fns, out: [], sceneId: scene.id, seq: { n: 0 } };

  checkObjects(scene, ctx);

  const notation: string[] = [];
  for (const eq of scene.equations) {
    const issues = lintLatex(eq);
    if (issues.length) notation.push(eq + " — " + issues.join(", "));
  }
  push(ctx, {
    kind: "notation",
    status: notation.length ? "warning" : scene.equations.length ? "passed" : "unchecked",
    title: "LaTeX notation",
    detail: notation.length
      ? "The renderer will repair these, but the formula shown may differ: " + notation.join("; ")
      : scene.equations.length
        ? "All " + scene.equations.length + " formulas are well-formed for MathTex."
        : "This scene shows no formulas.",
  });

  const inDerivation = new Set(scene.derivation.map((d) => d.latex.replace(/\s+/g, "")));
  for (const eq of scene.equations) {
    if (inDerivation.has(eq.replace(/\s+/g, ""))) continue;
    checkEquation(eq, ctx, "Equation");
  }
  if (scene.derivation.length) checkDerivation(scene.derivation, ctx);

  if (scene.interactive) {
    const v = validateInteractive(scene.interactive);
    push(ctx, {
      kind: "interactive",
      status: v.ok ? "passed" : "failed",
      title: "Interactive model",
      detail: v.ok ? v.detail : "Removed from the lesson: " + v.reason + ".",
    });
  }

  if (scene.picture) {
    const v = validatePicture(scene.picture);
    push(ctx, {
      kind: "picture",
      status: !v.ok ? "failed" : v.checked ? "passed" : "unchecked",
      title: "Picture",
      detail: v.ok ? v.detail : "Not drawn: " + v.reason + ".",
    });
  }

  // 3D renders on the CPU at a few frames a second: a long 3D scene is the
  // usual reason a render runs out of time. Say so before anything renders.
  const planned = scene.frames.reduce((m, f) => Math.max(m, f.t + f.duration), 0);
  if (scene.threeD && planned > 15) {
    push(ctx, {
      kind: "structure",
      status: "warning",
      title: "Render budget",
      detail: "A 3D scene planned at " + Math.round(planned) + " s of animation; 3D scenes are kept to about 12 s so they render in time. Expect it to be shortened, or split it into a 2D scene and a short 3D one.",
    });
  }

  if (!scene.goal.trim() || (!scene.picture && !scene.objects.length && !scene.equations.length)) {
    push(ctx, { kind: "structure", status: "warning", title: "Scene content", detail: "The scene has no objects or formulas to show." });
  }
  return ctx.out;
}

/**
 * Check a whole plan. Returns the checks, and the plan with failing
 * interactive specs removed and derivable ones added: what the learner can
 * use is exactly what was checked.
 */
export function checkPlan(plan: Plan): { plan: Plan; checks: MathCheck[] } {
  const fns: Record<string, FnDef> = {};
  const checks: MathCheck[] = [];
  const scenes = plan.scenes.map((scene) => {
    let s = scene;
    let removed: string | null = null;
    if (s.interactive) {
      const v = validateInteractive(s.interactive);
      if (!v.ok) {
        removed = v.reason;
        s = { ...s, interactive: null };
      }
    }
    if (!s.interactive) {
      const derived = deriveInteractive(s, fns);
      if (derived) s = { ...s, interactive: derived };
    }
    let undrawn: string | null = null;
    if (s.picture) {
      const v = validatePicture(s.picture);
      // The scene is then drawn the older way, from its objects and equations.
      if (!v.ok) {
        undrawn = v.reason;
        s = { ...s, picture: null };
      }
    }
    checks.push(...checkScene(s, fns));
    if (undrawn) {
      checks.push({
        id: s.id + "-picture-removed", sceneId: s.id, kind: "picture", status: "warning",
        title: "Picture", detail: "Not drawn: " + undrawn + ".",
      });
    }
    if (removed) {
      checks.push({
        id: s.id + "-interactive-removed", sceneId: s.id, kind: "interactive", status: "failed",
        title: "Interactive model", detail: "Removed from the lesson: " + removed + ".",
      });
    }
    return s;
  });
  return { plan: { ...plan, scenes }, checks };
}

/** Run a list of steps (an explanation's derivation) through the same checker. */
export function checkSteps(steps: DerivationStep[], fns: Record<string, FnDef> = {}): MathCheck[] {
  const ctx: Ctx = { fns: { ...fns }, out: [], sceneId: null, seq: { n: 0 } };
  checkDerivation(steps, ctx);
  return ctx.out;
}

/** Check a single claimed statement, e.g. a quiz answer: "\int_0^2 x^2\,dx = \frac{8}{3}". */
export function checkClaim(latex: string, fns: Record<string, FnDef> = {}): Verdict {
  const st = parse(latex);
  if (st instanceof Unsupported) return { status: "unchecked", detail: "uses " + reason(st) + "." };
  if (st.rels.length !== 1 || st.rels[0] !== "=") return { status: "unchecked", detail: "not a single equation." };
  return compareSides(st.sides[0], st.sides[1], fns, { strict: true });
}

/** Function definitions a plan makes (f(x) = ... in graphs and equations), for later checks. */
export function planFunctions(plan: Plan): Record<string, FnDef> {
  const fns: Record<string, FnDef> = {};
  for (const scene of plan.scenes) checkScene(scene, fns);
  return fns;
}

// ---------------------------------------------------------------------------
// After code generation and rendering
// ---------------------------------------------------------------------------

const squash = (s: string) => s.replace(/\s+/g, "").replace(/\\\\/g, "\\");

/** Does each scene's code show the storyboard's formulas? (The video must match the lesson.) */
export function checkCorrespondence(plan: Plan, sceneCode: Record<string, string>): MathCheck[] {
  return plan.scenes.flatMap((scene) => {
    const code = sceneCode["Scene" + scene.id];
    if (!code || !scene.equations.length || scene.picture) return [];
    const flat = squash(code);
    const missing = scene.equations.filter((eq) => !flat.includes(squash(eq)));
    return [
      {
        id: scene.id + "-code",
        sceneId: scene.id,
        kind: "correspondence" as const,
        status: missing.length ? ("warning" as const) : ("passed" as const),
        title: "Formulas in the video",
        detail: missing.length
          ? missing.length + " of " + scene.equations.length + " storyboard formulas are not in the scene's code as written (the animator may have reworded them): " + missing.slice(0, 3).join("; ")
          : "Every storyboard formula appears in the scene's code.",
      },
    ];
  });
}

export type RenderedScene = { scene: string; duration: number | null; skipped?: string; audit: { kind: string; message: string }[] };

export function checkRender(plan: Plan, rendered: RenderedScene[], video: { bytes: number; duration: number | null } | null): MathCheck[] {
  const out: MathCheck[] = [];
  for (const scene of plan.scenes) {
    const r = rendered.find((x) => x.scene === "Scene" + scene.id);
    const id = scene.id + "-render";
    if (!r || r.skipped) {
      out.push({
        id, sceneId: scene.id, kind: "render", status: "failed", title: "Rendered clip",
        detail: r?.skipped ? "This scene failed to render and is missing from the video: " + r.skipped.split("\n")[0] : "No clip was produced for this scene.",
      });
      continue;
    }
    out.push({
      id, sceneId: scene.id, kind: "render",
      status: r.duration != null && r.duration >= 0.5 ? "passed" : "failed",
      title: "Rendered clip",
      detail: r.duration != null ? "Clip rendered, " + r.duration.toFixed(1) + "s long." : "The clip's length could not be read.",
    });
    const latex = r.audit.filter((a) => a.kind === "latex");
    if (latex.length) {
      out.push({
        id: scene.id + "-tex", sceneId: scene.id, kind: "notation", status: "failed", title: "Formulas as rendered",
        detail: latex.map((a) => a.message).join(" "),
      });
    }
    const layout = r.audit.filter((a) => a.kind !== "latex");
    if (layout.length) {
      out.push({
        id: scene.id + "-layout", sceneId: scene.id, kind: "render", status: "warning", title: "Layout",
        detail: layout.slice(0, 3).map((a) => a.message).join("; ") + (layout.length > 3 ? "; …" : ""),
      });
    }
  }
  out.push({
    id: "video", sceneId: null, kind: "render",
    status: video && video.bytes > 0 && (video.duration ?? 0) > 0 ? "passed" : "failed",
    title: "Final video",
    detail: video && video.bytes > 0
      ? "MP4 stored (" + (video.bytes / 1_048_576).toFixed(1) + " MB" + (video.duration ? ", " + video.duration.toFixed(1) + "s" : "") + ") and playable."
      : "No playable video file was stored.",
  });
  return out;
}
