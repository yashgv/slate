/**
 * Trusted templates: which scenes they take, what they emit, and that the
 * Python they emit computes exactly what lib/math computes (the numbers on
 * screen must match Math Checks and the browser canvas).
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PLANS } from "../bench/plans";
import { evaluate, newEnv } from "@/lib/math/evaluate";
import { parsePlain } from "@/lib/math/parse";
import { parsePlan, RenderOptions, type Scene } from "@/lib/schema";
import { compileScene, displayedSteps, plain, py, templateFor, templateHeader } from "@/lib/templates";

const options = RenderOptions.parse({ preset: "slate", level: "undergrad", space: "auto", approach: "intuition" });
const python = spawnSync("python", ["--version"]).status === 0 ? "python" : spawnSync("python3", ["--version"]).status === 0 ? "python3" : null;

describe("templateFor", () => {
  it("picks the template each representative scene needs", () => {
    const kinds = Object.fromEntries(Object.entries(PLANS).map(([k, p]) => [k, p.scenes.map((s) => templateFor(s).kind)]));
    expect(kinds).toEqual({
      algebra: ["card", "derivation", "card"],
      transformation: ["derivation"],
      derivative: ["graph", "derivation"],
      graph: ["graph"],
      riemann: ["riemann"],
      matrix: ["matrix"],
    });
  });

  const base = PLANS.derivative.scenes[0];
  const variant = (patch: Partial<Scene>) => templateFor({ ...base, ...patch });

  it("leaves 3D scenes to the model", () => {
    expect(variant({ threeD: true })).toEqual({ kind: null, reason: "3D scene" });
  });

  it("refuses a beat it cannot draw instead of silently dropping it", () => {
    const r = variant({ frames: [...base.frames, { t: 9, action: "Focus", targets: [], duration: 1 }] });
    expect(r.kind).toBeNull();
    expect((r as any).reason).toMatch(/no Focus beat/);
  });

  it("refuses an action outside the storyboard vocabulary", () => {
    expect((variant({ frames: [{ t: 0, action: "Explode", targets: [], duration: 1 }] }) as any).reason).toMatch(/unsupported action Explode/);
  });

  it("refuses an object it cannot draw", () => {
    expect((variant({ objects: [...base.objects, { id: "s", type: "Sphere", content: "" }] }) as any).reason).toMatch(/cannot draw Sphere/);
  });

  it("refuses a curve outside the evaluator (calculus inside the expression)", () => {
    const r = variant({ interactive: { ...base.interactive!, expr: "x!" } });
    expect(r.kind).toBeNull();
  });
});

describe("compileScene", () => {
  it("emits a self-contained class in the house style", () => {
    const out = compileScene(PLANS.derivative, PLANS.derivative.scenes[0], options)!;
    expect(out.kind).toBe("graph");
    expect(out.code).toMatch(/^class Scene1\(StudioScene\):/);
    expect(out.code).toContain('self.title_card("Why the derivative of x² is 2x", "Secants")');
    expect(out.code).toContain("f = lambda x: np.power(x, 2.0)");
    expect(out.code).toContain("secant_line(axes, f, a, h");
    expect(out.code).not.toMatch(/^\s*(import|from)\s/m);
  });

  it("shows numbers computed from the scene's own function", () => {
    const riemann = compileScene(PLANS.riemann, PLANS.riemann.scenes[0], options)!.code;
    // Left sum of x^2 on [0, 2] with 32 rectangles = 10416/4096; the area is 8/3.
    expect(riemann).toContain("S_{32} = 2.54");
    expect(riemann).toContain("\\\\text{area} \\\\approx 2.67");
    const matrix = compileScene(PLANS.matrix, PLANS.matrix.scenes[0], options)!.code;
    expect(matrix).toContain("M = [[1, 1], [0, 1]]");
    expect(matrix).toContain("\\\\det M = 1");
  });

  it("puts the derivation's reasons next to its steps", () => {
    const code = compileScene(PLANS.algebra, PLANS.algebra.scenes[1], options)!.code;
    expect(code).toContain('("2x = 8", "subtract 3 from both sides")');
    expect(code).toContain("self.highlight(result, color=accent(2))");
  });

  it("lays out every aspect ratio", () => {
    for (const aspect of ["16:9", "9:16", "1:1"] as const) {
      const code = compileScene(PLANS.derivative, PLANS.derivative.scenes[0], { ...options, aspect })!.code;
      expect(code).toContain("plane_axes(");
    }
  });
});

describe("displayedSteps", () => {
  it("continues '= ...' steps from the first step's left side", () => {
    const scene = { ...PLANS.transformation.scenes[0], derivation: [
      { latex: "f'(1) = \\lim_{h \\to 0} (2 + h)", relation: "start" as const, why: "" },
      { latex: "= 2", relation: "limit" as const, why: "let h \\to 0" },
    ] };
    expect(displayedSteps(scene).map((s) => s.latex)).toEqual(["f'(1) = \\lim_{h \\to 0} (2 + h)", "f'(1) = 2"]);
  });

  it("drops a bare leading '=' when there is no left side", () => {
    expect(displayedSteps(PLANS.transformation.scenes[0]).map((s) => s.latex)).toEqual([
      "x^2 + 6x + 5", "x^2 + 6x + 9 - 4", "(x+3)^2 - 4",
    ]);
  });
});

describe("words on screen", () => {
  const card = (goal: string, narration: string) => {
    const plan = parsePlan({ title: "Algorithms", story: "s", insight: "Steps that solve a problem.", scenes: [{ id: 1, title: "Every day", goal, narration }, { id: 2, title: "Next", goal: "g" }] });
    return compileScene(plan, plan.scenes[0], options)!.code;
  };

  it("never shows the class a note to whoever makes the video", () => {
    const code = card("Introduce algorithms using the picture of a recipe.", "A recipe is a list of steps.");
    expect(code).not.toContain("Introduce");
    expect(code.match(/A recipe is a list of steps/g)).toHaveLength(1);
    expect(card("Show a recipe.", "")).toContain("Steps that solve a problem.");
    expect(card("A recipe has an order.", "Watch.")).toContain("A recipe has an order.");
  });

  it("clears the caption before a sort's count takes its place", () => {
    const plan = parsePlan({ title: "t", story: "s", scenes: [{ id: 1, title: "Sorting", goal: "g", narration: "Watch the bars.", interactive: { kind: "sort", algorithm: "bubble", values: [4, 2, 7, 1] } }] });
    const code = compileScene(plan, plan.scenes[0], options)!.code;
    expect(code.indexOf("clear_caption")).toBeGreaterThan(code.indexOf("self.caption("));
    expect(code.indexOf("clear_caption")).toBeLessThan(code.indexOf("summary ="));
  });
});

describe("plain", () => {
  it("turns LaTeX into readable words for Text", () => {
    expect(plain("let $h \\to 0$")).toBe("let h → 0");
    expect(plain("the area under x^2 is \\frac{8}{3}")).toBe("the area under x² is 8/3");
    expect(plain("\\dfrac{a + b}{2} and x^{10}")).toBe("(a + b)/2 and x¹⁰");
  });
});

describe.skipIf(!python)("emitted Python against lib/math (needs python with numpy)", () => {
  const EXPRS = [
    "x^2", "2*x^2 - 1", "sin(3*x)", "exp(-x^2/2)", "sqrt(x)", "1/x", "ln(x)", "log(x)", "abs(x-1)",
    "x^(1/3)", "(-x)^2", "2^x", "sec(x)", "max(x, 0)", "3(x+1)", "-x^2", "x^-1", "tanh(x) + cos(x)/2", "pi*x + e",
  ];
  const XS = [-2, -0.5, 0, 0.5, 1, 2.5];

  it("agrees value for value, and on where the function is undefined", () => {
    const cases = EXPRS.map((src) => ({ src, py: py(parsePlain(src), (s) => (s === "x" ? "x" : null)) }));
    const script = [
      "import json, math, sys, warnings",
      "import numpy as np",
      "warnings.simplefilter('ignore')",
      "out = []",
      "for c in json.load(sys.stdin):",
      "    f = eval('lambda x: ' + c['py'], {'np': np, 'math': math})",
      "    row = []",
      "    for x in " + JSON.stringify(XS) + ":",
      "        try:",
      "            v = float(f(float(x)))",
      "        except Exception:",
      "            v = float('nan')",
      "        row.append(v if math.isfinite(v) else None)",
      "    out.append(row)",
      "print(json.dumps(out))",
    ].join("\n");
    const res = spawnSync(python!, ["-c", script], { input: JSON.stringify(cases), encoding: "utf8" });
    expect(res.stderr).toBe("");
    const got: (number | null)[][] = JSON.parse(res.stdout);
    cases.forEach((c, i) => {
      XS.forEach((x, j) => {
        let want: number;
        try {
          want = evaluate(parsePlain(c.src), newEnv({ x }));
        } catch {
          want = NaN;
        }
        const p = got[i][j];
        if (!Number.isFinite(want)) expect(p, c.src + " at " + x).toBeNull();
        else expect(p, c.src + " at " + x).toBeCloseTo(want, 9);
      });
    });
  });

  it("produces files the renderer's sandbox accepts", () => {
    const files = Object.values(PLANS).map((plan) => templateHeader(plan) + plan.scenes.map((s) => compileScene(plan, s, options)!.code).join(""));
    const script = [
      "import json, sys",
      "sys.path.insert(0, " + JSON.stringify(path.resolve("renderer")) + ")",
      "from sandbox import inspect_script",
      "print(json.dumps([[r.ok, r.problems, r.scenes] for r in (inspect_script(src) for src in json.load(sys.stdin))]))",
    ].join("\n");
    const res = spawnSync(python!, ["-c", script], { input: JSON.stringify(files), encoding: "utf8" });
    const results: [boolean, string[], string[]][] = JSON.parse(res.stdout);
    results.forEach(([ok, problems, scenes], i) => {
      expect(problems, Object.keys(PLANS)[i]).toEqual([]);
      expect(ok).toBe(true);
      expect(scenes.length).toBe(Object.values(PLANS)[i].scenes.length);
    });
  });
});
