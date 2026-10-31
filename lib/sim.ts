/**
 * Simulations shared by every renderer of a concept. The browser canvas, the
 * Manim template and the tests all call these functions, and the Manim
 * template embeds their output as data, so the video and the live experiment
 * cannot disagree: there is one computation, drawn twice.
 *
 *   descend   gradient descent on y = f(x): iterates, slopes, the verdict
 *   sortTrace a sorting algorithm, step by step: compares, swaps, writes
 *   search    breadth- or depth-first search: visit order and frontier
 *
 * Every function is pure and deterministic (same input, same frames).
 */

// ---------------------------------------------------------------------------
// Gradient descent
// ---------------------------------------------------------------------------

export type DescentOutcome = "converged" | "diverged" | "oscillating" | "running";

export type Descent = {
  xs: number[];
  ys: number[];
  /** f'(x_k), by central difference. */
  slopes: number[];
  outcome: DescentOutcome;
  /** f''(x) near the end, the curvature that decides stability. NaN when unknown. */
  curvature: number;
  /** One sentence: why it did what it did, from the numbers. */
  why: string;
};

export function derivative(f: (x: number) => number, x: number) {
  const h = 1e-5 * Math.max(1, Math.abs(x));
  return (f(x + h) - f(x - h)) / (2 * h);
}

export function secondDerivative(f: (x: number) => number, x: number) {
  const h = 1e-3 * Math.max(1, Math.abs(x));
  return (f(x + h) - 2 * f(x) + f(x - h)) / (h * h);
}

const round = (v: number, d = 3) => {
  const r = Number(v.toPrecision(d));
  return Object.is(r, -0) ? 0 : r;
};

/**
 * x_{k+1} = x_k - rate * f'(x_k), for `steps` steps or until it settles or
 * escapes `range` (ten times its width counts as escaped).
 */
export function descend(f: (x: number) => number, start: number, rate: number, steps: number, range: [number, number]): Descent {
  const n = Math.max(0, Math.min(200, Math.round(steps)));
  const span = range[1] - range[0];
  const xs = [start];
  const ys = [f(start)];
  const slopes = [derivative(f, start)];
  let outcome: DescentOutcome = "running";
  for (let k = 0; k < n; k++) {
    const x = xs[k] - rate * slopes[k];
    const y = f(x);
    if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x - (range[0] + range[1]) / 2) > 5 * span) {
      outcome = "diverged";
      break;
    }
    xs.push(x);
    ys.push(y);
    slopes.push(derivative(f, x));
    if (Math.abs(x - xs[k]) < 1e-6 * span && Math.abs(slopes[k + 1]) < 1e-4) {
      outcome = "converged";
      break;
    }
  }
  const last = xs[xs.length - 1];
  if (outcome === "running" && xs.length > 4) {
    const d = xs.slice(-5).map((x, i, a) => (i ? x - a[i - 1] : 0)).slice(1);
    const alternating = d.every((v, i) => i === 0 || Math.sign(v) === -Math.sign(d[i - 1]));
    const shrinking = Math.abs(d[d.length - 1]) < Math.abs(d[0]) * 0.98;
    if (Math.abs(slopes[slopes.length - 1]) < 1e-3) outcome = "converged";
    else if (alternating && !shrinking) outcome = Math.abs(d[d.length - 1]) > Math.abs(d[0]) * 1.02 ? "diverged" : "oscillating";
  }
  const curvature = secondDerivative(f, Number.isFinite(last) ? last : start);
  const factor = 1 - rate * curvature;
  let why: string;
  if (!Number.isFinite(curvature) || Math.abs(curvature) < 1e-9) {
    why = `Each step moves by ${round(rate)} × the slope; where the curve is flat the steps shrink to nothing.`;
  } else if (curvature < 0) {
    why = `The curve bends downward here (f'' ≈ ${round(curvature)}), so stepping downhill keeps speeding up.`;
  } else if (Math.abs(factor) < 1) {
    why = `Near the minimum, each step multiplies the distance to it by 1 − η·f'' ≈ ${round(factor)}; |${round(factor)}| < 1, so it shrinks${factor < 0 ? " while hopping across the minimum" : ""}.`;
  } else if (Math.abs(factor) > 1) {
    why = `Near the minimum, each step multiplies the distance to it by 1 − η·f'' ≈ ${round(factor)}; |${round(factor)}| > 1, so every step overshoots further. Stability needs η < 2/f'' ≈ ${round(2 / curvature)}.`;
  } else {
    why = `η·f'' ≈ 2: each step lands exactly as far from the minimum on the other side, so it bounces forever.`;
  }
  return { xs, ys, slopes, outcome, curvature, why };
}

// ---------------------------------------------------------------------------
// Sorting
// ---------------------------------------------------------------------------

export const SORTS = ["bubble", "insertion", "selection", "merge"] as const;
export type SortAlgorithm = (typeof SORTS)[number];

export type SortFrame = {
  values: number[];
  /** Indices being compared or written this step. */
  active: number[];
  op: "compare" | "swap" | "write" | "done";
  /** Indices known to be in their final place. */
  sorted: number[];
  note: string;
};

export type SortTrace = { frames: SortFrame[]; comparisons: number; writes: number };

/** Every step of the algorithm on `input` (at most 600 frames; inputs of up to 16 values). */
export function sortTrace(input: number[], algorithm: SortAlgorithm): SortTrace {
  const a = input.slice(0, 16);
  const frames: SortFrame[] = [];
  let comparisons = 0;
  let writes = 0;
  const sorted = new Set<number>();
  const push = (active: number[], op: SortFrame["op"], note: string) => {
    if (frames.length < 600) frames.push({ values: a.slice(), active, op, sorted: [...sorted].sort((x, y) => x - y), note });
  };
  const cmp = (i: number, j: number) => {
    comparisons++;
    push([i, j], "compare", `compare ${a[i]} and ${a[j]}`);
    return a[i] > a[j];
  };
  const swap = (i: number, j: number) => {
    [a[i], a[j]] = [a[j], a[i]];
    writes += 2;
    push([i, j], "swap", `swap: ${a[j]} and ${a[i]} trade places`);
  };

  if (algorithm === "bubble") {
    for (let end = a.length - 1; end > 0; end--) {
      let swapped = false;
      for (let i = 0; i < end; i++) if (cmp(i, i + 1)) (swap(i, i + 1), (swapped = true));
      sorted.add(end);
      if (!swapped) {
        for (let k = 0; k < end; k++) sorted.add(k);
        break;
      }
    }
  } else if (algorithm === "insertion") {
    for (let i = 1; i < a.length; i++) {
      for (let j = i; j > 0 && cmp(j - 1, j); j--) swap(j - 1, j);
    }
  } else if (algorithm === "selection") {
    for (let i = 0; i < a.length - 1; i++) {
      let m = i;
      for (let j = i + 1; j < a.length; j++) if (cmp(m, j)) m = j;
      if (m !== i) swap(i, m);
      sorted.add(i);
    }
  } else {
    const merge = (lo: number, hi: number) => {
      if (hi - lo < 1) return;
      const mid = Math.floor((lo + hi) / 2);
      merge(lo, mid);
      merge(mid + 1, hi);
      const left = a.slice(lo, mid + 1);
      const right = a.slice(mid + 1, hi + 1);
      let i = 0;
      let j = 0;
      for (let k = lo; k <= hi; k++) {
        let takeLeft: boolean;
        if (i < left.length && j < right.length) {
          comparisons++;
          push([lo + i, mid + 1 + j], "compare", `compare ${left[i]} and ${right[j]}`);
          takeLeft = left[i] <= right[j];
        } else takeLeft = i < left.length;
        a[k] = takeLeft ? left[i++] : right[j++];
        writes++;
        push([k], "write", `write ${a[k]} into position ${k + 1}`);
      }
    };
    merge(0, a.length - 1);
  }
  for (let k = 0; k < a.length; k++) sorted.add(k);
  push([], "done", `sorted with ${comparisons} comparisons`);
  return { frames, comparisons, writes };
}

/** Comparisons each algorithm makes in the worst case, for the explanation. */
export function sortComplexity(algorithm: SortAlgorithm, n: number) {
  const nlogn = Math.ceil(n * Math.log2(Math.max(2, n)));
  return algorithm === "merge" ? { big: "O(n log n)", worst: nlogn } : { big: "O(n²)", worst: (n * (n - 1)) / 2 };
}

/** A deterministic shuffle (mulberry32), so a "random" array is the same in the video and the lab. */
export function seededValues(n: number, seed: number): number[] {
  let t = seed >>> 0;
  const rand = () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
  const out = Array.from({ length: Math.max(2, Math.min(16, n)) }, (_, i) => i + 1);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// ---------------------------------------------------------------------------
// Graph search
// ---------------------------------------------------------------------------

export const SEARCHES = ["bfs", "dfs"] as const;
export type SearchAlgorithm = (typeof SEARCHES)[number];

export type SearchFrame = {
  current: string | null;
  visited: string[];
  /** The queue (BFS) or stack (DFS), front first. */
  frontier: string[];
  /** The edge just followed to discover a node. */
  edge: [string, string] | null;
  note: string;
};

export type SearchTrace = { frames: SearchFrame[]; order: string[]; parent: Record<string, string | null> };

export function adjacency(nodes: string[], edges: [string, string][]) {
  const adj = new Map<string, string[]>(nodes.map((n) => [n, []]));
  for (const [u, v] of edges) {
    if (!adj.has(u) || !adj.has(v) || u === v) continue;
    if (!adj.get(u)!.includes(v)) adj.get(u)!.push(v);
    if (!adj.get(v)!.includes(u)) adj.get(v)!.push(u);
  }
  for (const list of adj.values()) list.sort();
  return adj;
}

/** BFS or DFS from `start` on an undirected graph; neighbours in alphabetical order. */
export function search(nodes: string[], edges: [string, string][], start: string, algorithm: SearchAlgorithm): SearchTrace {
  const adj = adjacency(nodes, edges);
  const frames: SearchFrame[] = [];
  const order: string[] = [];
  const parent: Record<string, string | null> = {};
  if (!adj.has(start)) return { frames, order, parent };
  // BFS marks a node when it joins the queue, so it is queued once. DFS marks it
  // when it is popped, so it visits in the same order as the recursive version;
  // a node can then sit on the stack twice, and the stale copy is skipped.
  const seen = new Set<string>([start]);
  const via: Record<string, string | null> = { [start]: null };
  let frontier = [start];
  const kind = algorithm === "bfs" ? "queue" : "stack";
  frames.push({ current: null, visited: [], frontier: [...frontier], edge: null, note: `put ${start} on the ${kind}` });
  while (frontier.length && frames.length < 400) {
    // The front of the list is the queue's head (BFS) or the stack's top (DFS).
    const u = frontier[0];
    frontier = frontier.slice(1);
    if (order.includes(u)) {
      frames.push({ current: null, visited: [...order], frontier: [...frontier], edge: null, note: `${u} was already visited: skip it` });
      continue;
    }
    order.push(u);
    parent[u] = via[u] ?? null;
    frames.push({ current: u, visited: [...order], frontier: [...frontier], edge: parent[u] ? [parent[u]!, u] : null, note: `visit ${u}` });
    const fresh = adj.get(u)!.filter((v) => (algorithm === "bfs" ? !seen.has(v) : !order.includes(v)));
    for (const v of fresh) {
      seen.add(v);
      via[v] = u;
    }
    if (fresh.length) {
      frontier = algorithm === "bfs" ? [...frontier, ...fresh] : [...fresh, ...frontier.filter((v) => !fresh.includes(v))];
      frames.push({
        current: u,
        visited: [...order],
        frontier: [...frontier],
        edge: null,
        note: `${fresh.join(", ")} ${algorithm === "bfs" ? "discovered from " + u + ": join the back of the queue" : "pushed on top of the stack from " + u}`,
      });
    }
  }
  frames.push({ current: null, visited: [...order], frontier: [], edge: null, note: `done: visited ${order.join(" → ")}` });
  return { frames, order, parent };
}

/** Hops from start to every reached node along the search tree: BFS gives shortest paths, DFS need not. */
export function depths(trace: SearchTrace) {
  const d: Record<string, number> = {};
  for (const n of trace.order) d[n] = trace.parent[n] == null ? 0 : d[trace.parent[n]!] + 1;
  return d;
}

/** Node positions on a circle, in the unit box [-1, 1]²: same layout in the canvas and the video. */
export function circleLayout(nodes: string[]): Record<string, [number, number]> {
  const out: Record<string, [number, number]> = {};
  nodes.forEach((n, i) => {
    const t = Math.PI / 2 - (2 * Math.PI * i) / nodes.length;
    out[n] = [round(Math.cos(t), 4), round(Math.sin(t), 4)];
  });
  return out;
}
