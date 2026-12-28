/**
 * What a learner types, made readable for the evaluator.
 *
 * Students write `x²`, `2xcos(x^2)`, `sin x`, `e^{2x}`, `(x+2)(x+2)`, paste
 * LaTeX, or use `·`, `×`, `−`. This turns all of that into the parser's plain
 * syntax. Where a line can honestly be read two ways (`sin x^2`, `1/2x`,
 * `e^2x`) it does not guess: it raises Ambiguous with both readings, and the
 * learner picks one.
 */
import { parseLatex, parsePlain, Unsupported, type Node } from "@/lib/math/parse";
import { toLatex } from "@/lib/math/symbolic";

export class Ambiguous extends Error {
  constructor(readonly question: string, readonly options: { label: string; text: string; from?: string }[]) {
    super(question);
    this.name = "Ambiguous";
  }
}

const FUNCS = ["arcsin", "arccos", "arctan", "sinh", "cosh", "tanh", "sqrt", "sin", "cos", "tan", "sec", "csc", "cot", "exp", "abs", "ln", "log"];
const WORDS = ["theta", "alpha", "beta", "lambda", "pi"];

const UNICODE: [RegExp, string][] = [
  [/²/g, "^2"], [/³/g, "^3"], [/⁴/g, "^4"], [/⁵/g, "^5"], [/[·⋅×∙]/g, "*"], [/[−–—]/g, "-"], [/÷/g, "/"],
  [/√\s*\(/g, "sqrt("], [/√\s*([A-Za-z0-9]+)/g, "sqrt($1)"], [/π/g, "pi"], [/θ/g, "theta"], [/\{/g, "("], [/\}/g, ")"],
  [/\[/g, "("], [/\]/g, ")"],
];

type Tok = { t: "num" | "var" | "fn" | "op"; v: string };

function tokens(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) {
      i++;
    } else if (/[0-9.]/.test(c)) {
      let j = i;
      while (j < src.length && /[0-9.]/.test(src[j])) j++;
      out.push({ t: "num", v: src.slice(i, j) });
      i = j;
    } else if (/[A-Za-z]/.test(c)) {
      // A run of letters: function names and Greek words first, else one letter per variable (xy = x*y).
      let j = i;
      while (j < src.length && /[A-Za-z]/.test(src[j])) j++;
      const run = src.slice(i, j);
      let k = 0;
      while (k < run.length) {
        const f = FUNCS.find((name) => run.startsWith(name, k));
        const w = WORDS.find((name) => run.startsWith(name, k));
        if (f) {
          out.push({ t: "fn", v: f });
          k += f.length;
        } else if (w) {
          out.push({ t: "var", v: w });
          k += w.length;
        } else {
          out.push({ t: "var", v: run[k] });
          k++;
        }
      }
      i = j;
    } else if ("+-*/^(),".includes(c)) {
      out.push({ t: "op", v: c });
      i++;
    } else {
      throw new Unsupported("I can't read the character '" + c + "'");
    }
  }
  return out;
}

const atomEnd = (t: Tok | undefined) => t && (t.t === "num" || t.t === "var" || (t.t === "op" && t.v === ")"));
const atomStart = (t: Tok | undefined) => t && (t.t === "num" || t.t === "var" || t.t === "fn" || (t.t === "op" && t.v === "("));

/** Plain syntax with every multiplication explicit and every function call parenthesised. */
function explicit(src: string): string {
  const ts = tokens(src);
  const out: string[] = [];
  for (let i = 0; i < ts.length; i++) {
    const t = ts[i];
    if (t.t === "fn") {
      const next = ts[i + 1];
      if (next?.t === "op" && next.v === "^" && ts[i + 2]?.t === "num" && ts[i + 3]?.t !== "op") {
        // sin^2 x = (sin x)^2
        const p = ts[i + 2].v;
        const [arg, j] = bareArgument(ts, i + 3, t.v);
        pushProduct(out, "(" + t.v + "(" + arg + "))^" + p);
        i = j;
        continue;
      }
      if (next && !(next.t === "op" && next.v === "(")) {
        const [arg, j] = bareArgument(ts, i + 1, t.v);
        pushProduct(out, t.v + "(" + arg + ")");
        i = j;
        continue;
      }
      pushProduct(out, t.v);
      continue;
    }
    if (t.t === "op" && t.v === "/" && ts[i + 1]?.t === "num" && ts[i + 2] && (ts[i + 2].t === "var" || ts[i + 2].t === "fn")) {
      const n = ts[i + 1].v;
      const rest = ts[i + 2].v;
      throw new Ambiguous("Does “/" + n + rest + "” divide by " + n + rest + ", or by " + n + " only?", [
        { label: "\\div (" + n + rest + ")", text: "/(" + n + rest + ")", from: "/" + n + rest },
        { label: "\\div " + n + " \\text{, then } \\times " + rest, text: "/" + n + "*" + rest, from: "/" + n + rest },
      ]);
    }
    if (t.t === "op" && t.v === "^" && out[out.length - 1] === "e" && ts[i + 1]?.t === "num" && ts[i + 2]?.t === "var") {
      const n = ts[i + 1].v;
      const v = ts[i + 2].v;
      throw new Ambiguous("Is “e^" + n + v + "” the power e^(" + n + v + "), or e^" + n + " times " + v + "?", [
        { label: "e^{" + n + v + "}", text: "e^(" + n + v + ")", from: "e^" + n + v },
        { label: "e^{" + n + "} " + v, text: "e^" + n + "*" + v, from: "e^" + n + v },
      ]);
    }
    if (t.t === "op") {
      if (t.v === "(" && atomEnd(prevTok(ts, i))) out.push("*");
      out.push(t.v);
      continue;
    }
    pushProduct(out, t.v, atomEnd(prevTok(ts, i)) && atomStart(t));
  }
  return out.join("");
}

function prevTok(ts: Tok[], i: number) {
  return ts[i - 1];
}

function pushProduct(out: string[], s: string, implicit?: boolean | undefined) {
  const last = out[out.length - 1];
  const needs = implicit ?? (last !== undefined && (/[0-9A-Za-z)]$/.test(last)));
  if (needs) out.push("*");
  out.push(s);
}

/**
 * The argument of a function written without brackets: `sin x`, `sin 2x`,
 * `cos3x`. A power after it (`sin x^2`) is genuinely ambiguous.
 */
function bareArgument(ts: Tok[], from: number, name: string): [string, number] {
  let j = from;
  const parts: string[] = [];
  while (ts[j] && (ts[j].t === "num" || ts[j].t === "var")) {
    parts.push(ts[j].v);
    j++;
  }
  if (!parts.length) throw new Unsupported(name + " needs something to act on");
  const arg = parts.join("*");
  if (ts[j]?.t === "op" && ts[j].v === "^") {
    const p = ts[j + 1]?.v ?? "2";
    const shown = parts.join("");
    throw new Ambiguous("Does “" + name + " " + shown + "^" + p + "” mean " + name + " of " + shown + "^" + p + ", or (" + name + " " + shown + ")^" + p + "?", [
      { label: "\\" + name + "\\left(" + shown + "^{" + p + "}\\right)", text: name + "(" + shown + "^" + p + ")", from: name + shown + "^" + p },
      { label: "\\left(\\" + name + " " + shown + "\\right)^{" + p + "}", text: "(" + name + "(" + shown + "))^" + p, from: name + shown + "^" + p },
    ]);
  }
  return [arg, j - 1];
}

/** One expression the learner wrote, as a tree. Throws Unsupported or Ambiguous. */
export function readExpression(src: string): Node {
  let s = src.trim();
  if (!s) throw new Unsupported("empty");
  if (/\\[A-Za-z]/.test(s)) {
    const st = parseLatex(s);
    if (st.sides.length !== 1) throw new Unsupported("expected one expression");
    return st.sides[0];
  }
  for (const [re, to] of UNICODE) s = s.replace(re, to);
  return parsePlain(explicit(s));
}

/** The same, as LaTeX for display (or the source if it cannot be read). */
export function displayLatex(src: string): string {
  try {
    return toLatex(readExpression(src));
  } catch {
    return "\\text{" + src.replace(/[{}\\]/g, "") + "}";
  }
}

// ---------------------------------------------------------------------------
// The task a problem statement asks for
// ---------------------------------------------------------------------------

export type TaskKind = "expand" | "factor" | "simplify" | "differentiate" | "evaluate";

export type Task = {
  kind: TaskKind;
  expression: Node;
  source: string;
  /** Differentiation variable, or the variable being substituted. */
  variable: string;
  /** evaluate: the values to substitute. */
  at?: Record<string, number>;
  /** The kind was inferred from the working, not stated. */
  inferred?: boolean;
};

export type Detected =
  | { ok: true; task: Task }
  | { ok: false; reason: "unsupported"; topic: string }
  | { ok: false; reason: "no-task"; expression: string }
  | { ok: false; reason: "unreadable"; detail: string }
  | { ok: false; reason: "ambiguous"; question: string; options: { label: string; text: string; from?: string }[] };

const UNSUPPORTED: [RegExp, string][] = [
  [/\b(integrat\w*|antiderivative)\b|∫|\\int/i, "integration"],
  [/\b(solve|roots? of|zeros? of)\b/i, "an equation other than a linear one in one unknown"],
  [/\b(prove|proof|show that)\b/i, "proofs"],
  [/\blim(it)?\b|\\lim/i, "limits"],
  [/\b(matri(x|ces)|eigen\w*|determinant)\b/i, "linear algebra"],
  [/\b(probability|expected value|variance)\b/i, "probability"],
];

const KINDS: [RegExp, TaskKind][] = [
  [/\b(differentiate|derivative|d\/dx|dy\/dx|rate of change|f'\(x\)|slope of the tangent)\b|d\/dx/i, "differentiate"],
  [/\b(expand|multiply out|remove the brackets|foil)\b/i, "expand"],
  [/\b(factori[sz]e|factor)\b/i, "factor"],
  [/\b(evaluate|substitute|find the value|work out the value|value of)\b|\b(when|at|if|for)\s+[a-z]\s*=/i, "evaluate"],
  [/\b(simplify|simplified)\b/i, "simplify"],
];

/** Read the problem statement: what to do, to which expression, with which variable. */
export function detectTask(problem: string, hasWorking: boolean): Detected {
  const text = problem.trim();
  for (const [re, topic] of UNSUPPORTED) if (re.test(text)) return { ok: false, reason: "unsupported", topic };

  const kind = KINDS.find(([re]) => re.test(text))?.[1] ?? null;
  const at: Record<string, number> = {};
  let s = text;
  if (kind === "evaluate") {
    for (const m of text.matchAll(/\b([a-z])\s*=\s*(-?\d+(?:\.\d+)?)/gi)) at[m[1]] = Number(m[2]);
    s = s.replace(/\b(when|at|if|for|where)?\s*[a-z]\s*=\s*-?\d+(\.\d+)?\s*(and|,)?/gi, " ");
  }
  const wrt = text.match(/(?:with respect to|w\.?r\.?t\.?)\s+([a-z])\b/i)?.[1];
  s = s
    .replace(/(?:with respect to|w\.?r\.?t\.?)\s+[a-z]\b/gi, " ")
    .replace(/\b(please|find|the|of|and|then|fully|completely|expression|function|differentiate|derivative|expand|multiply out|remove the brackets|foil|factori[sz]e|factor|simplify|evaluate|substitute|work out|value|into|compute|calculate|what is|whats|rate of change)\b/gi, " ")
    .replace(/d\/dx|dy\/dx/gi, " ")
    .replace(/^[\s:,.?]+|[\s:,.?]+$/g, "")
    .replace(/^\s*(y|f\s*\(\s*[a-z]\s*\)|g\s*\(\s*[a-z]\s*\))\s*=\s*/i, "")
    .trim();
  if (!s) return { ok: false, reason: "unreadable", detail: "I couldn't find an expression in the problem." };

  let expression: Node;
  try {
    expression = readExpression(s);
  } catch (e) {
    if (e instanceof Ambiguous) return { ok: false, reason: "ambiguous", question: e.question, options: e.options };
    return { ok: false, reason: "unreadable", detail: "I couldn't read “" + s + "”: " + (e as Error).message + "." };
  }

  const resolved = kind ?? (hasWorking ? "simplify" : null);
  if (!resolved) return { ok: false, reason: "no-task", expression: s };
  const vars = [...collectVars(expression)];
  const variable = wrt ?? (vars.includes("x") ? "x" : vars[0] ?? "x");
  if (resolved === "evaluate" && !Object.keys(at).length) {
    return { ok: false, reason: "unreadable", detail: "Which value should I substitute? Add it to the problem, e.g. “when x = 3”." };
  }
  return { ok: true, task: { kind: resolved, expression, source: s, variable, at: resolved === "evaluate" ? at : undefined, inferred: !kind } };
}

function collectVars(n: Node, out = new Set<string>()): Set<string> {
  switch (n.k) {
    case "sym": if (n.name !== "pi" && n.name !== "e") out.add(n.name); break;
    case "neg": case "abs": case "fact": collectVars(n.a, out); break;
    case "bin": collectVars(n.a, out); collectVars(n.b, out); break;
    case "fn": n.args.forEach((a) => collectVars(a, out)); break;
    case "apply": out.add(n.name); collectVars(n.arg, out); break;
  }
  return out;
}

// ---------------------------------------------------------------------------
// The learner's working, as steps
// ---------------------------------------------------------------------------

export type RawStep = { line: number; text: string; label: string | null };

/** "f'(x)", "y", "dy/dx", "d/dx(...)", "u", "du/dx": names for what follows, not steps. */
const LABEL = /^\s*(y'*|[a-z]'+\s*\(\s*[a-z]\s*\)|[fgh]\s*\(\s*[a-z]\s*\)|d[a-z]\/d[a-z]|d\/d[a-z]\s*\(.*\)|d\/d[a-z]\s*\[.*\]|[uvw]|du\/dx|dy\/du|ans(wer)?|answer)\s*$/i;

/**
 * Lines of working, split at "=" so a chain `a = b = c` is three steps. A
 * leading label (`f'(x) =`, `u =`) is kept with its step.
 */
export function splitWorking(attempt: string): RawStep[] {
  const out: RawStep[] = [];
  attempt.split(/\r?\n/).forEach((lineText, line) => {
    const parts = lineText.split("=").map((p) => p.trim());
    let label: string | null = null;
    parts.forEach((p, i) => {
      if (!p) return;
      if (i < parts.length - 1 && LABEL.test(p)) {
        label = p.replace(/\s+/g, "");
        return;
      }
      out.push({ line, text: p, label });
      label = null;
    });
  });
  return out;
}
