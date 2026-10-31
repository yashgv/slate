/**
 * A small parser for the maths Slate shows: the LaTeX a storyboard puts in
 * MathTex (`\frac{(1+h)^2-1}{h}`, `\int_0^2 x^2\,dx`) and the plain syntax of
 * interactive scenes (`a*x^2 + b`). Both produce the same tree, which
 * evaluate.ts computes numerically.
 *
 * It covers the notation a derivation is usually written in, not all of
 * LaTeX. Anything outside it (vectors, matrices, sets, ellipses) throws
 * Unsupported, and the caller reports that statement as "not checked" rather
 * than guessing.
 */

export type Node =
  | { k: "num"; v: number }
  | { k: "sym"; name: string }
  | { k: "neg"; a: Node }
  | { k: "bin"; op: "+" | "-" | "*" | "/" | "^"; a: Node; b: Node }
  /** A built-in function: sin, sqrt, log (args[1] = base), ... */
  | { k: "fn"; name: string; args: Node[] }
  /**
   * `f(x)`: a call when `f` is a defined function, otherwise `f * (x)`.
   * Only the evaluator knows which, so the parser keeps both readings open.
   */
  | { k: "apply"; name: string; primes: number; arg: Node }
  | { k: "fact"; a: Node }
  | { k: "abs"; a: Node }
  | { k: "deriv"; body: Node; v: string; order: number }
  | { k: "int"; body: Node; v: string; lo: Node; hi: Node }
  | { k: "sum" | "prod"; body: Node; v: string; lo: Node; hi: Node }
  | { k: "lim"; body: Node; v: string; to: Node }
  | { k: "binom"; n: Node; r: Node };

export type Relation = "=" | "approx" | "neq" | "<" | ">" | "le" | "ge" | "to" | "implies" | "iff" | "equiv";

/** `a = b = c` or `x^2 - 4 = 0`: sides joined by relations, left to right. */
export type Statement = { sides: Node[]; rels: Relation[] };

export class Unsupported extends Error {
  constructor(what: string) {
    super(what);
    this.name = "Unsupported";
  }
}

const FUNCTIONS = new Set([
  "sin", "cos", "tan", "sec", "csc", "cot", "arcsin", "arccos", "arctan",
  "sinh", "cosh", "tanh", "ln", "log", "exp", "sqrt", "abs", "floor", "ceil",
  "min", "max", "sign",
]);

const GREEK = new Set([
  "alpha", "beta", "gamma", "delta", "epsilon", "varepsilon", "zeta", "eta", "theta", "vartheta",
  "iota", "kappa", "lambda", "mu", "nu", "xi", "rho", "sigma", "tau", "upsilon", "phi", "varphi",
  "chi", "psi", "omega", "Gamma", "Delta", "Theta", "Lambda", "Xi", "Sigma", "Phi", "Psi", "Omega", "ell",
]);

const RELATIONS: Record<string, Relation> = {
  "=": "=", "<": "<", ">": ">",
  "\\approx": "approx", "\\neq": "neq", "\\ne": "neq", "\\le": "le", "\\leq": "le", "\\leqslant": "le",
  "\\ge": "ge", "\\geq": "ge", "\\geqslant": "ge", "\\to": "to", "\\rightarrow": "to",
  "\\Rightarrow": "implies", "\\implies": "implies", "\\iff": "iff", "\\Leftrightarrow": "iff",
  "\\equiv": "equiv", "\\sim": "approx",
};

/** Spacing and display commands that carry no mathematics. */
const IGNORED = new Set([
  "\\,", "\\;", "\\:", "\\!", "\\ ", "\\quad", "\\qquad", "\\displaystyle", "\\textstyle",
  "\\limits", "\\nolimits", "\\big", "\\Big", "\\bigg", "\\Bigg",
]);

type Tok = { t: "num" | "id" | "cmd" | "op"; v: string };

function tokenize(src: string, latex: boolean): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(c)) {
      let j = i;
      while (j < src.length && /[0-9.]/.test(src[j])) j++;
      // Plain syntax allows 1e-3; LaTeX writes 10^{-3}.
      if (!latex && /[eE]/.test(src[j] ?? "") && /[-+0-9]/.test(src[j + 1] ?? "")) {
        j += 2;
        while (j < src.length && /[0-9]/.test(src[j])) j++;
      }
      const v = src.slice(i, j);
      if (!/^(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(v)) throw new Unsupported("malformed number " + v);
      out.push({ t: "num", v });
      i = j;
      continue;
    }
    if (/[A-Za-z]/.test(c)) {
      if (latex) {
        // In LaTeX adjacent letters are a product: xy = x*y.
        out.push({ t: "id", v: c });
        i++;
      } else {
        let j = i;
        while (j < src.length && /[A-Za-z0-9_]/.test(src[j])) j++;
        out.push({ t: "id", v: src.slice(i, j) });
        i = j;
      }
      continue;
    }
    if (c === "\\" && latex) {
      const m = src.slice(i).match(/^\\([A-Za-z]+|.)/);
      if (!m) throw new Unsupported("stray backslash");
      out.push({ t: "cmd", v: "\\" + m[1] });
      i += m[0].length;
      continue;
    }
    if (c === "\\") throw new Unsupported("backslash in plain syntax");
    if (c === "*" && src[i + 1] === "*" && !latex) {
      out.push({ t: "op", v: "^" });
      i += 2;
      continue;
    }
    if ((c === "<" || c === ">") && src[i + 1] === "=") {
      out.push({ t: "op", v: c + "=" });
      i += 2;
      continue;
    }
    if ("+-*/^_()[]{}=<>!|,'".includes(c)) {
      out.push({ t: "op", v: c });
      i++;
      continue;
    }
    // Unicode maths (·, ≤, π, ²) would also crash MathTex; checks.ts flags it.
    throw new Unsupported("unexpected character '" + c + "'");
  }
  return out.filter((tk) => !(tk.t === "cmd" && IGNORED.has(tk.v)));
}

class Parser {
  private i = 0;
  /** Inside an integral body: stop before the trailing `dx`. */
  private integrand = 0;

  constructor(private toks: Tok[], private latex: boolean) {}

  private peek(o = 0): Tok | undefined {
    return this.toks[this.i + o];
  }
  private next(): Tok {
    const t = this.toks[this.i++];
    if (!t) throw new Unsupported("unexpected end of expression");
    return t;
  }
  private isOp(v: string, o = 0) {
    const t = this.peek(o);
    return Boolean(t && t.t === "op" && t.v === v);
  }
  private isCmd(v: string, o = 0) {
    const t = this.peek(o);
    return Boolean(t && t.t === "cmd" && t.v === v);
  }
  private expectOp(v: string) {
    const t = this.next();
    if (t.t !== "op" || t.v !== v) throw new Unsupported("expected '" + v + "' but found '" + t.v + "'");
  }
  done() {
    return this.i >= this.toks.length;
  }

  private relationAt(): Relation | null {
    const t = this.peek();
    if (!t) return null;
    if (t.t === "op") {
      if (t.v === "<=") return "le";
      if (t.v === ">=") return "ge";
      return RELATIONS[t.v] ?? null;
    }
    if (t.t === "cmd") return RELATIONS[t.v] ?? null;
    return null;
  }

  statement(): Statement {
    // A step may open with its relation ("= 2 + h", continuing the previous line).
    const sides: Node[] = [];
    const rels: Relation[] = [];
    if (this.relationAt()) {
      rels.push(this.relationAt()!);
      this.i++;
      sides.push({ k: "sym", name: "__previous__" });
    }
    sides.push(this.expr());
    for (let rel = this.relationAt(); rel; rel = this.relationAt()) {
      this.i++;
      rels.push(rel);
      sides.push(this.expr());
    }
    if (!this.done()) throw new Unsupported("could not read past '" + this.peek()!.v + "'");
    return { sides, rels };
  }

  expr(): Node {
    let a = this.term();
    for (;;) {
      if (this.isOp("+")) {
        this.i++;
        a = { k: "bin", op: "+", a, b: this.term() };
      } else if (this.isOp("-")) {
        this.i++;
        a = { k: "bin", op: "-", a, b: this.term() };
      } else if (this.isCmd("\\pm") || this.isCmd("\\mp")) {
        throw new Unsupported("± has two values");
      } else return a;
    }
  }

  private startsFactor(): boolean {
    const t = this.peek();
    if (!t) return false;
    if (this.integrand && this.atDifferential()) return false;
    if (t.t === "num" || t.t === "id") return true;
    if (t.t === "op") return t.v === "(" || t.v === "[" || (this.latex && t.v === "{") || t.v === "|";
    if (t.t === "cmd") {
      if (RELATIONS[t.v]) return false;
      return !["\\cdot", "\\times", "\\div", "\\right", "\\pm", "\\mp", "\\rvert", "\\rangle"].includes(t.v);
    }
    return false;
  }

  /** `dx`, `d x`, `\mathrm{d}x` at the end of an integral. */
  private atDifferential(): boolean {
    const t = this.peek();
    if (t?.t === "id" && t.v === "d" && this.peek(1)?.t === "id") return true;
    if (t?.t === "cmd" && (t.v === "\\mathrm" || t.v === "\\text") && this.isOp("{", 1)) {
      const inner = this.peek(2);
      return inner?.t === "id" && inner.v === "d" && this.isOp("}", 3);
    }
    return false;
  }

  term(): Node {
    let a = this.unary();
    for (;;) {
      if (this.isOp("*") || this.isCmd("\\cdot") || this.isCmd("\\times")) {
        this.i++;
        a = { k: "bin", op: "*", a, b: this.unary() };
      } else if (this.isOp("/") || this.isCmd("\\div")) {
        this.i++;
        a = { k: "bin", op: "/", a, b: this.unary() };
      } else if (this.startsFactor()) {
        // Implicit multiplication: 2x, 2(x + 1), x \sin x.
        a = { k: "bin", op: "*", a, b: this.power() };
      } else return a;
    }
  }

  private unary(): Node {
    if (this.isOp("-")) {
      this.i++;
      return { k: "neg", a: this.unary() };
    }
    if (this.isOp("+")) {
      this.i++;
      return this.unary();
    }
    return this.power();
  }

  private power(): Node {
    const base = this.postfix(this.primary());
    if (this.isOp("^")) {
      this.i++;
      return { k: "bin", op: "^", a: base, b: this.exponent() };
    }
    return base;
  }

  /** LaTeX `x^2`/`x^{n+1}` takes one token or a group; plain `x^-2` takes a unary. */
  private exponent(): Node {
    if (!this.latex) return this.unary();
    if (this.isOp("{")) return this.group("{", "}");
    const t = this.next();
    if (t.t === "num") {
      // x^10 renders as x^1 0 in LaTeX: one digit, exactly as MathTex shows it.
      if (t.v.length > 1) {
        this.toks.splice(this.i, 0, { t: "num", v: t.v.slice(1) });
        return { k: "num", v: Number(t.v[0]) };
      }
      return { k: "num", v: Number(t.v) };
    }
    if (t.t === "id") return { k: "sym", name: t.v };
    if (t.t === "cmd") {
      this.i--;
      return this.primary();
    }
    if (t.t === "op" && t.v === "-") return { k: "neg", a: this.exponent() };
    throw new Unsupported("unreadable exponent");
  }

  private postfix(a: Node): Node {
    while (this.isOp("!")) {
      this.i++;
      a = { k: "fact", a };
    }
    return a;
  }

  private group(open: string, close: string): Node {
    this.expectOp(open);
    const saved = this.integrand;
    this.integrand = 0;
    const e = this.expr();
    this.integrand = saved;
    this.expectOp(close);
    return e;
  }

  /** Text of a `{...}` group or a single token, for names like subscripts. */
  private rawGroup(): string {
    if (this.isOp("{")) {
      this.i++;
      let depth = 1;
      let s = "";
      for (;;) {
        const t = this.next();
        if (t.t === "op" && t.v === "{") depth++;
        if (t.t === "op" && t.v === "}" && --depth === 0) break;
        s += t.v.replace(/^\\/, "");
      }
      return s;
    }
    return this.next().v.replace(/^\\/, "");
  }

  /** Optional `_{...}` subscript on a variable name. */
  private subscripted(name: string): string {
    if (this.isOp("_")) {
      this.i++;
      const sub = this.rawGroup();
      if (!/^[A-Za-z0-9]+$/.test(sub)) throw new Unsupported("subscript " + sub);
      return name + "_" + sub;
    }
    return name;
  }

  private primes(): number {
    let n = 0;
    while (this.isOp("'")) {
      this.i++;
      n++;
    }
    return n;
  }

  /** A variable, or `f(x)` / `f'(x)` (call-or-product, decided at evaluation). */
  private named(name: string): Node {
    const full = this.subscripted(name);
    const primes = this.primes();
    if (this.isOp("(") || this.isCmd("\\left")) {
      const arg = this.isOp("(") ? this.group("(", ")") : this.leftRight();
      return { k: "apply", name: full, primes, arg };
    }
    if (primes) throw new Unsupported(full + "' without an argument");
    return { k: "sym", name: full };
  }

  /** The argument of `\sin x`, `\ln 2x`: factors up to the next operator or function. */
  private fnArgument(): Node {
    if (this.isOp("(")) return this.postfix(this.group("(", ")"));
    if (this.isCmd("\\left")) return this.postfix(this.leftRight());
    let a = this.power();
    while (this.peek()?.t === "num" || this.peek()?.t === "id") {
      if (this.integrand && this.atDifferential()) break;
      a = { k: "bin", op: "*", a, b: this.power() };
    }
    return a;
  }

  private func(name: string): Node {
    let power: Node | null = null;
    let base: Node | null = null;
    if (name === "log" && this.isOp("_")) {
      this.i++;
      base = this.isOp("{") ? this.group("{", "}") : this.exponent();
    }
    if (this.isOp("^")) {
      this.i++;
      power = this.exponent();
    }
    if (name === "min" || name === "max") {
      this.expectOp("(");
      const args = [this.expr()];
      while (this.isOp(",")) {
        this.i++;
        args.push(this.expr());
      }
      this.expectOp(")");
      return { k: "fn", name, args };
    }
    const arg = this.fnArgument();
    // \sin^{-1} x is arcsin x, not 1/sin x.
    if (power && power.k === "neg" && power.a.k === "num" && power.a.v === 1 && ["sin", "cos", "tan"].includes(name)) {
      return { k: "fn", name: "arc" + name, args: [arg] };
    }
    const call: Node = { k: "fn", name, args: base ? [arg, base] : [arg] };
    return power ? { k: "bin", op: "^", a: call, b: power } : call;
  }

  private leftRight(): Node {
    this.i++; // \left
    const open = this.next();
    const opener = open.v;
    const closer: Record<string, string> = { "(": ")", "[": "]", "|": "|", "\\{": "\\}", "\\lvert": "\\rvert", ".": "" };
    if (!(opener in closer)) throw new Unsupported("\\left" + opener);
    const saved = this.integrand;
    this.integrand = 0;
    const e = this.expr();
    this.integrand = saved;
    if (!this.isCmd("\\right")) throw new Unsupported("\\left without \\right");
    this.i++;
    this.next(); // the closing delimiter
    return opener === "|" || opener === "\\lvert" ? { k: "abs", a: e } : e;
  }

  /** `_{n=1}^{N}` bounds of a sum or product. */
  private indexBounds(): { v: string; lo: Node; hi: Node } {
    this.expectOp("_");
    this.expectOp("{");
    const vt = this.next();
    if (vt.t !== "id") throw new Unsupported("sum index");
    this.expectOp("=");
    const lo = this.expr();
    this.expectOp("}");
    this.expectOp("^");
    const hi = this.exponent();
    return { v: vt.v, lo, hi };
  }

  private primary(): Node {
    const t = this.next();

    if (t.t === "num") return { k: "num", v: Number(t.v) };

    if (t.t === "id") {
      if (!this.latex) {
        if (FUNCTIONS.has(t.v)) {
          if (!this.isOp("(")) throw new Unsupported(t.v + " needs parentheses");
          this.i++;
          const args = [this.expr()];
          while (this.isOp(",")) {
            this.i++;
            args.push(this.expr());
          }
          this.expectOp(")");
          return { k: "fn", name: t.v, args };
        }
        return this.named(t.v);
      }
      return this.named(t.v);
    }

    if (t.t === "op") {
      if (t.v === "(") {
        this.i--;
        return this.group("(", ")");
      }
      if (t.v === "[") {
        this.i--;
        return this.group("[", "]");
      }
      if (t.v === "{" && this.latex) {
        this.i--;
        return this.group("{", "}");
      }
      if (t.v === "|") {
        const e = this.expr();
        this.expectOp("|");
        return { k: "abs", a: e };
      }
      throw new Unsupported("unexpected '" + t.v + "'");
    }

    // ---- LaTeX commands --------------------------------------------------
    const cmd = t.v.slice(1);
    if (cmd === "left") {
      this.i--;
      return this.leftRight();
    }
    if (cmd === "frac" || cmd === "dfrac" || cmd === "tfrac") return this.frac();
    if (cmd === "sqrt") {
      if (this.isOp("[")) {
        const n = this.group("[", "]");
        const a = this.group("{", "}");
        return { k: "bin", op: "^", a, b: { k: "bin", op: "/", a: { k: "num", v: 1 }, b: n } };
      }
      return { k: "fn", name: "sqrt", args: [this.isOp("{") ? this.group("{", "}") : this.exponent()] };
    }
    if (cmd === "binom") return { k: "binom", n: this.group("{", "}"), r: this.group("{", "}") };
    if (cmd === "pi") return { k: "sym", name: "pi" };
    if (cmd === "infty") return { k: "num", v: Infinity };
    if (cmd === "lvert") {
      const e = this.expr();
      if (!this.isCmd("\\rvert")) throw new Unsupported("\\lvert without \\rvert");
      this.i++;
      return { k: "abs", a: e };
    }
    if (cmd === "operatorname" || cmd === "mathrm" || cmd === "text") {
      const name = this.rawGroup();
      if (FUNCTIONS.has(name)) return this.func(name);
      if (cmd === "mathrm" && /^[A-Za-z]$/.test(name)) return this.named(name);
      throw new Unsupported("\\" + cmd + "{" + name + "}");
    }
    if (FUNCTIONS.has(cmd)) return this.func(cmd);
    if (GREEK.has(cmd)) return this.named(cmd);
    if (cmd === "int") return this.integral();
    if (cmd === "sum" || cmd === "prod") {
      const { v, lo, hi } = this.indexBounds();
      return { k: cmd, body: this.term(), v, lo, hi };
    }
    if (cmd === "lim") {
      this.expectOp("_");
      this.expectOp("{");
      const vt = this.next();
      if (vt.t !== "id" && !(vt.t === "cmd" && GREEK.has(vt.v.slice(1)))) throw new Unsupported("limit variable");
      if (!this.isCmd("\\to") && !this.isCmd("\\rightarrow")) throw new Unsupported("limit arrow");
      this.i++;
      const to = this.expr();
      // A one-sided limit's ^+ / ^- (\lim_{x \to 0^+}) is read as two-sided.
      this.expectOp("}");
      return { k: "lim", body: this.term(), v: vt.v.replace(/^\\/, ""), to };
    }
    throw new Unsupported("\\" + cmd);
  }

  private frac(): Node {
    // \frac{d}{dx} f, \frac{d^2}{dx^2} f, \frac{df}{dx}
    const save = this.i;
    const deriv = this.tryDerivative();
    if (deriv) return deriv;
    this.i = save;
    const num = this.group("{", "}");
    const den = this.group("{", "}");
    return { k: "bin", op: "/", a: num, b: den };
  }

  private tryDerivative(): Node | null {
    const raw = () => {
      // Collect the plain tokens of a {...} group: "d", "d^2", "df", "dx", "dx^2".
      if (!this.isOp("{")) return null;
      this.i++;
      const parts: string[] = [];
      while (!this.isOp("}")) {
        const t = this.peek();
        if (!t || parts.length > 6) return null;
        parts.push(t.v);
        this.i++;
      }
      this.i++;
      return parts.join("");
    };
    const num = raw();
    if (num == null) return null;
    const m = num.match(/^d(\^(\d))?([A-Za-z])?$/);
    if (!m) return null;
    const den = raw();
    if (den == null) return null;
    const dm = den.match(/^d([A-Za-z])(\^(\d))?$/);
    if (!dm) return null;
    const order = Number(m[2] ?? 1);
    if (order !== Number(dm[3] ?? 1) || order > 2) return null;
    const v = dm[1];
    if (m[3]) {
      // \frac{df}{dx}: the derivative of a named function at v.
      return { k: "deriv", body: { k: "apply", name: m[3], primes: 0, arg: { k: "sym", name: v } }, v, order };
    }
    const body = this.isOp("(") || this.isCmd("\\left") ? this.fnArgument() : this.term();
    return { k: "deriv", body, v, order };
  }

  private integral(): Node {
    let lo: Node | null = null;
    let hi: Node | null = null;
    for (let n = 0; n < 2; n++) {
      if (this.isOp("_")) {
        this.i++;
        lo = this.exponent();
      } else if (this.isOp("^")) {
        this.i++;
        hi = this.exponent();
      }
    }
    if (!lo || !hi) throw new Unsupported("indefinite integral");
    this.integrand++;
    const body = this.term();
    this.integrand--;
    if (!this.atDifferential()) throw new Unsupported("integral without dx");
    if (this.peek()?.t === "cmd") {
      this.i += 4; // \mathrm { d }
    } else {
      this.i++;
    }
    const v = this.next();
    if (v.t !== "id") throw new Unsupported("integration variable");
    return { k: "int", body, v: v.v, lo, hi };
  }
}

/** Parse one LaTeX statement: `a = b`, `f'(x) = 2x`, `\int_0^2 x^2\,dx = \frac{8}{3}`. */
export function parseLatex(src: string): Statement {
  const p = new Parser(tokenize(src, true), true);
  return p.statement();
}

/** Parse a plain expression for an interactive scene: `a*x^2 + b`, `sin(k*x)`. */
export function parsePlain(src: string): Node {
  if (src.length > 300) throw new Unsupported("expression too long");
  const p = new Parser(tokenize(src, false), false);
  const e = p.expr();
  if (!p.done()) throw new Unsupported("trailing input");
  return e;
}
