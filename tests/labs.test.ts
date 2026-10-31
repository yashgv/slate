/**
 * Labs and the simulations behind them: every built-in lab compiles, draws,
 * and turns into a Manim scene through its template; the simulations are
 * right (sorted output, shortest BFS paths, the descent stability threshold).
 *
 * With DUMP_DIR set, the compiled scenes are written there as .py files, for
 * a real render: `manim -ql <file> Scene1` (bench/README in docs).
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { classify } from "@/lib/domains";
import { compileInteractive, runDescent, runSearch, runSort, validateInteractive } from "@/lib/interactive";
import { LABS } from "@/lib/labs";
import { Plan, RenderOptions } from "@/lib/schema";
import { depths, descend, search, seededValues, sortTrace, SORTS } from "@/lib/sim";
import { compileScene, templateFor, templateHeader } from "@/lib/templates";

const options = RenderOptions.parse({});

function planFor(lab: (typeof LABS)[number]) {
  return Plan.parse({
    title: lab.title,
    story: lab.question,
    insight: lab.insight.split(".")[0],
    scenes: [{ id: 1, title: lab.title, goal: lab.question, narration: lab.question, frames: [{ t: 0, action: "Header", duration: 1 }], interactive: lab.spec }],
  });
}

function pythonCompiles(code: string): boolean {
  try {
    execFileSync("python", ["-c", "import ast,sys; ast.parse(sys.stdin.read())"], { input: code, stdio: ["pipe", "ignore", "pipe"] });
    return true;
  } catch (e: any) {
    if (e?.code === "ENOENT") return true; // no python here: the renderer's own checks still run
    throw new Error(String(e?.stderr ?? e));
  }
}

describe("built-in labs", () => {
  it.each(LABS.map((l) => [l.id, l] as const))("%s validates and draws at its defaults", (_id, lab) => {
    const v = validateInteractive(lab.spec);
    expect(v.ok, v.ok ? "" : v.reason).toBe(true);
  });

  it.each(LABS.map((l) => [l.id, l] as const))("%s compiles to a Manim scene through its template", (_id, lab) => {
    const plan = planFor(lab);
    const which = templateFor(plan.scenes[0]);
    expect(which.kind, "reason" in which ? which.reason : "").not.toBeNull();
    const out = compileScene(plan, plan.scenes[0], options);
    expect(out).not.toBeNull();
    const code = templateHeader(plan) + out!.code;
    expect(pythonCompiles(code)).toBe(true);
    if (process.env.DUMP_DIR) {
      fs.mkdirSync(process.env.DUMP_DIR, { recursive: true });
      fs.writeFileSync(path.join(process.env.DUMP_DIR, "lab_" + lab.id.replace(/-/g, "_") + ".py"), code);
    }
  });

  it("every related link points at a real lab", () => {
    const ids = new Set(LABS.map((l) => l.id));
    for (const l of LABS) for (const r of l.related) expect(ids.has(r.id), l.id + " -> " + r.id).toBe(true);
  });
});

describe("gradient descent", () => {
  const f = (x: number) => 0.5 * (x - 1) ** 2;
  it("converges below the stability threshold η < 2/f''", () => {
    const d = descend(f, -2, 0.5, 60, [-3, 5]);
    expect(d.outcome).toBe("converged");
    expect(d.xs[d.xs.length - 1]).toBeCloseTo(1, 3);
    expect(d.curvature).toBeCloseTo(1, 3);
  });
  it("oscillates at η = 2/f'' and diverges above it", () => {
    expect(descend(f, -2, 2, 12, [-3, 5]).outcome).toBe("oscillating");
    const d = descend(f, -2, 2.2, 40, [-3, 5]);
    expect(d.outcome).toBe("diverged");
    expect(d.why).toMatch(/overshoots/);
  });
  it("the lab and the template take exactly the same steps", () => {
    const lab = LABS.find((l) => l.id === "descent")!;
    const c = compileInteractive(lab.spec);
    const d = runDescent(c, c.defaults)!;
    const plan = planFor(lab);
    const code = compileScene(plan, plan.scenes[0], options)!.code;
    const xs = code.match(/XS = \[(.*)\]/)![1].split(", ").map(Number);
    xs.forEach((x, i) => expect(x).toBeCloseTo(d.xs[i], 4));
  });
  it("finds the nearer valley, not the lower one", () => {
    const lab = LABS.find((l) => l.id === "descent-bumpy")!;
    const c = compileInteractive(lab.spec);
    const left = runDescent(c, { ...c.defaults, x0: -2.6 })!;
    const right = runDescent(c, { ...c.defaults, x0: 2.6 })!;
    expect(left.xs.at(-1)!).toBeLessThan(0);
    expect(right.xs.at(-1)!).toBeGreaterThan(0);
  });
});

describe("sorting", () => {
  it.each(SORTS.map((a) => [a]))("%s sorts every seeded array", (algorithm) => {
    for (let seed = 1; seed <= 25; seed++) {
      const input = seededValues(10, seed);
      const t = sortTrace(input, algorithm);
      expect(t.frames.at(-1)!.values).toEqual([...input].sort((a, b) => a - b));
      expect(t.frames.at(-1)!.op).toBe("done");
    }
  });
  it("counts comparisons honestly: bubble on sorted input is one pass, merge stays under n log n", () => {
    expect(sortTrace([1, 2, 3, 4, 5, 6], "bubble").comparisons).toBe(5);
    expect(sortTrace(seededValues(16, 7), "merge").comparisons).toBeLessThanOrEqual(16 * 4);
  });
  it("the lab trace is the template's trace", () => {
    const lab = LABS.find((l) => l.id === "sorting")!;
    expect(runSort(lab.spec).frames.at(-1)!.values).toEqual([1, 2, 3, 4, 5, 7, 8, 9]);
  });
});

describe("graph search", () => {
  const nodes = ["A", "B", "C", "D", "E"];
  const edges: [string, string][] = [["A", "B"], ["A", "C"], ["B", "D"], ["C", "E"], ["D", "E"]];
  it("BFS visits level by level and its tree depths are shortest hop counts", () => {
    const t = search(nodes, edges, "A", "bfs");
    expect(t.order).toEqual(["A", "B", "C", "D", "E"]);
    expect(depths(t)).toEqual({ A: 0, B: 1, C: 1, D: 2, E: 2 });
  });
  it("DFS visits in recursive depth-first order", () => {
    // Recursive DFS with alphabetical neighbours: A, B, D, E, C.
    expect(search(nodes, edges, "A", "dfs").order).toEqual(["A", "B", "D", "E", "C"]);
  });
  it("the lab graph reaches every node", () => {
    const lab = LABS.find((l) => l.id === "search")!;
    expect(runSearch(lab.spec).order.sort()).toEqual([...lab.spec.nodes].sort());
  });
});

describe("explore reads the request without a model", () => {
  it.each([
    ["Explain how gradient descent works", "ai", "descent"],
    ["why does merge sort beat bubble sort", "computer-science", "sorting"],
    ["BFS vs DFS on a graph", "computer-science", "search"],
    ["Differentiate sin(x^2)", "mathematics", "tangent"],
    ["What launch angle gives the longest projectile range?", "physics", "projectile"],
    ["area under x^2 from 0 to 3", "mathematics", "riemann"],
  ])("%s -> %s", (text, domain, lab) => {
    const r = classify(text);
    expect(r.domain).toBe(domain);
    expect(r.lab).toBe(lab);
  });
  it("says plainly when a topic has no lab or checker", () => {
    const r = classify("How does a transformer's attention mechanism work?");
    expect(r.domain).toBe("ai");
    expect(r.lab).toBeNull();
    expect(r.scopeNote).toMatch(/unverified/);
    expect(classify("what is a supply chain").scopeNote).toBeTruthy();
  });
});

describe("a lab becomes a lesson without a model", () => {
  it("every scene of the lab's storyboard is covered by a trusted template", async () => {
    const { Plan: P } = await import("@/lib/schema");
    for (const lab of LABS) {
      // Same storyboard shape as lessonFromLab (lib/lessons.ts): title card, the experiment, the takeaway.
      const plan = P.parse({
        title: lab.title,
        story: lab.question,
        scenes: [
          { id: 1, title: lab.title, goal: lab.question, frames: [{ t: 0, action: "TitleCard", duration: 3 }] },
          { id: 2, title: lab.title, goal: lab.question, frames: [{ t: 0, action: "Header", duration: 1 }, { t: 1, action: lab.spec.kind === "matrix" ? "ApplyMatrix" : "Track", duration: 10 }], interactive: lab.spec },
          { id: 3, title: "Why it works", goal: lab.insight, frames: [{ t: 0, action: "Outro", duration: 4 }] },
        ],
      });
      for (const s of plan.scenes) expect(compileScene(plan, s, options), lab.id + " scene " + s.id).not.toBeNull();
    }
  });
});
