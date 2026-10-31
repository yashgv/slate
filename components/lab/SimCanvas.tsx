"use client";

import * as React from "react";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { compileInteractive, runDescent, runSearch, runSort, type Values } from "@/lib/interactive";
import { fmt } from "@/lib/math/checks";
import type { Interactive } from "@/lib/schema";
import { circleLayout, depths, SEARCHES, sortComplexity, SORTS, type SortAlgorithm } from "@/lib/sim";
import { prefersReducedMotion } from "@/lib/theme";
import { cn } from "@/lib/utils";

const W = 640;
const H = 400;
const PAD = 34;

/** What the canvas shows right now, in words: the lab's "what changed and why" reads it. */
export type SimState = { text: string; why: string };

/**
 * The step-through canvases: gradient descent, sorting and graph search. The
 * frames come from lib/sim.ts, the function the Manim template embeds, so the
 * video and this canvas show the same run.
 */
export function SimCanvas({
  spec,
  colors,
  background,
  onState,
}: {
  spec: Interactive;
  colors: string[];
  background: string;
  onState?: (s: SimState) => void;
}) {
  const compiled = React.useMemo(() => {
    try {
      return compileInteractive(spec);
    } catch {
      return null;
    }
  }, [spec]);
  const [values, setValues] = React.useState<Values>(compiled?.defaults ?? {});
  const [algorithm, setAlgorithm] = React.useState(spec.algorithm);
  const [array, setArray] = React.useState(spec.values);
  const [frame, setFrame] = React.useState(spec.kind === "descent" ? Number.MAX_SAFE_INTEGER : 0);
  const [playing, setPlaying] = React.useState(false);
  const [speed, setSpeed] = React.useState(1);
  React.useEffect(() => {
    setValues(compiled?.defaults ?? {});
    setAlgorithm(spec.algorithm);
    setArray(spec.values);
    // Descent opens on the finished run (the path is the point); step-through kinds open at the start.
    setFrame(spec.kind === "descent" ? Number.MAX_SAFE_INTEGER : 0);
    setPlaying(false);
  }, [compiled, spec]);

  const run = React.useMemo(() => {
    if (!compiled) return null;
    if (spec.kind === "descent") {
      const d = runDescent(compiled, values);
      return d ? { kind: "descent" as const, d, count: d.xs.length } : null;
    }
    if (spec.kind === "sort") {
      const t = runSort({ ...spec, algorithm, values: array });
      return { kind: "sort" as const, t, count: t.frames.length };
    }
    const t = runSearch({ ...spec, algorithm });
    return { kind: "search" as const, t, count: t.frames.length };
  }, [compiled, spec, values, algorithm, array]);

  const last = Math.max(0, (run?.count ?? 1) - 1);
  const k = Math.min(frame, last);

  // Playback: a timer per frame; reduced motion jumps straight to the end instead of animating.
  React.useEffect(() => {
    if (!playing) return;
    if (prefersReducedMotion()) {
      setFrame(last);
      setPlaying(false);
      return;
    }
    if (k >= last) {
      setPlaying(false);
      return;
    }
    const base = spec.kind === "descent" ? 450 : 380;
    const t = setTimeout(() => setFrame((f) => Math.min(last, f + 1)), base / speed);
    return () => clearTimeout(t);
  }, [playing, k, last, speed, spec.kind]);

  // A parameter change restarts the run from the beginning, at the end for descent (its result is the point).
  const change = (fn: () => void) => {
    fn();
    setPlaying(false);
    setFrame(spec.kind === "descent" ? Number.MAX_SAFE_INTEGER : 0);
  };

  const state: SimState | null = React.useMemo(() => {
    if (!run) return null;
    if (run.kind === "descent") {
      const { d } = run;
      const x = d.xs[Math.min(k, d.xs.length - 1)];
      return {
        text: `Step ${Math.min(k, d.xs.length - 1)} of ${d.xs.length - 1}: x = ${fmt(+x.toFixed(4))}, f(x) = ${fmt(+d.ys[Math.min(k, d.ys.length - 1)].toFixed(4))}. Outcome: ${d.outcome === "running" ? "still approaching the minimum" : d.outcome}.`,
        why: d.why,
      };
    }
    if (run.kind === "sort") {
      const f = run.t.frames[k];
      const big = sortComplexity(algorithm as SortAlgorithm, array.length);
      return {
        text: `Step ${k} of ${last}: ${f.note} (${run.t.comparisons} comparisons in the whole run, for ${array.length} values).`,
        why: `${algorithm[0].toUpperCase() + algorithm.slice(1)} sort is ${big.big}: at most about ${big.worst} comparisons for ${array.length} values.`,
      };
    }
    const f = run.t.frames[k];
    const hops = depths(run.t);
    return {
      text: `${f.note}. ${algorithm === "bfs" ? "Queue" : "Stack"}: ${f.frontier.join(", ") || "empty"}.`,
      why:
        algorithm === "bfs"
          ? `BFS finishes every node at distance d before any at d + 1, so its tree gives the fewest hops: ${run.t.order.map((n) => n + " " + hops[n]).join(", ")}.`
          : `DFS follows one branch as deep as it goes before backing up, so the path it finds to a node need not be the shortest.`,
    };
  }, [run, k, algorithm, array.length]);

  React.useEffect(() => {
    if (state) onState?.(state);
  }, [state, onState]);

  if (!compiled || !run || !state) {
    return <p className="text-sm text-muted-foreground">This experiment could not be built from its settings.</p>;
  }

  const [c0, c1, c2, c3] = [colors[0], colors[1] ?? colors[0], colors[2] ?? colors[0], colors[3] ?? colors[0]];
  const ink = "rgba(230,236,242,";
  let svg: React.ReactNode = null;

  if (run.kind === "descent") {
    const { d } = run;
    const f = (x: number) => compiled.f(x, values);
    const [x0, x1] = spec.x;
    const [y0, y1] = spec.y ?? [Math.min(...d.ys.filter(Number.isFinite), 0), Math.max(...d.ys.filter(Number.isFinite), 1)];
    const sx = (x: number) => PAD + ((x - x0) / (x1 - x0)) * (W - 2 * PAD);
    const sy = (y: number) => H - PAD - ((y - y0) / (y1 - y0)) * (H - 2 * PAD);
    let path = "";
    for (let i = 0; i <= 400; i++) {
      const x = x0 + ((x1 - x0) * i) / 400;
      const y = f(x);
      if (Number.isFinite(y)) path += (path ? "L" : "M") + sx(x).toFixed(1) + "," + sy(Math.max(y0 - (y1 - y0), Math.min(y1 + (y1 - y0), y))).toFixed(1);
    }
    const shown = d.xs.slice(0, k + 1);
    const visible = (x: number, y: number) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
    svg = (
      <>
        <line x1={PAD} y1={sy(Math.max(y0, 0))} x2={W - PAD} y2={sy(Math.max(y0, 0))} stroke={ink + "0.35)"} />
        <path d={path} fill="none" stroke={c0} strokeWidth={2.6} />
        {shown.slice(1).map((x, i) => {
          const xa = shown[i];
          const [ya, yb] = [f(xa), f(x)];
          if (!visible(xa, ya) && !visible(x, yb)) return null;
          return <line key={i} x1={sx(xa)} y1={sy(ya)} x2={sx(x)} y2={sy(yb)} stroke={c1} strokeWidth={2} strokeOpacity={0.5 + (0.5 * (i + 1)) / shown.length} markerEnd="url(#sim-head)" />;
        })}
        {shown.map((x, i) =>
          visible(x, f(x)) ? <circle key={"p" + i} cx={sx(x)} cy={sy(f(x))} r={i === shown.length - 1 ? 7 : 3} fill={i === shown.length - 1 ? c2 : c1} /> : null,
        )}
      </>
    );
  } else if (run.kind === "sort") {
    const f = run.t.frames[k];
    const n = f.values.length;
    const slot = (W - 2 * PAD) / n;
    const top = Math.max(...f.values, 1);
    svg = (
      <>
        {f.values.map((v, i) => {
          const h = ((H - 2 * PAD - 20) * v) / top;
          const color = f.active.includes(i) ? c1 : f.sorted.includes(i) ? c3 : c0;
          return (
            <g key={i}>
              <rect x={PAD + i * slot + slot * 0.11} y={H - PAD - 20 - h} width={slot * 0.78} height={h} rx={3} fill={color} fillOpacity={0.9} />
              <text x={PAD + i * slot + slot / 2} y={H - PAD - 4} textAnchor="middle" fontSize="13" fill={ink + "0.75)"} className="figure">
                {v}
              </text>
            </g>
          );
        })}
      </>
    );
  } else {
    const f = run.t.frames[k];
    const pos = circleLayout(spec.nodes);
    const P = (n: string): [number, number] => [W / 2 + pos[n][0] * 150, H / 2 - pos[n][1] * 150];
    const treeEdge = (u: string, v: string) => f.visited.includes(v) && run.t.parent[v] === u && f.visited.includes(u);
    svg = (
      <>
        {spec.edges.map(([u, v]) => {
          const on = treeEdge(u, v) || treeEdge(v, u);
          const now = f.edge && ((f.edge[0] === u && f.edge[1] === v) || (f.edge[0] === v && f.edge[1] === u));
          return <line key={u + v} x1={P(u)[0]} y1={P(u)[1]} x2={P(v)[0]} y2={P(v)[1]} stroke={now || on ? c1 : ink + "0.25)"} strokeWidth={now ? 5 : on ? 3.5 : 2} />;
        })}
        {spec.nodes.map((n) => {
          const idx = f.visited.indexOf(n);
          const waiting = f.frontier.includes(n);
          return (
            <g key={n}>
              <circle cx={P(n)[0]} cy={P(n)[1]} r={20} fill={idx >= 0 ? c1 : background} stroke={n === f.current ? c2 : waiting ? c3 : c0} strokeWidth={n === f.current ? 4 : 2.5} strokeDasharray={waiting ? "4 3" : undefined} />
              <text x={P(n)[0]} y={P(n)[1] + 5} textAnchor="middle" fontSize="15" fontWeight="600" fill={idx >= 0 ? "#0f141a" : "#e6ecf2"}>
                {n}
              </text>
              {idx >= 0 && (
                <text x={P(n)[0] + 22} y={P(n)[1] - 16} fontSize="12" fill={c1} className="figure">
                  {idx + 1}
                </text>
              )}
            </g>
          );
        })}
      </>
    );
  }

  const choices = spec.kind === "sort" ? SORTS : spec.kind === "search" ? SEARCHES : null;
  const btn = "inline-flex h-9 items-center gap-1.5 rounded-lg border bg-card px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40";

  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-xl border surface-stage" style={{ background }}>
        <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={state.text}>
          <defs>
            <marker id="sim-head" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" fill={c1} />
            </marker>
          </defs>
          {svg}
        </svg>
      </div>
      <p className="sr-only" aria-live="polite">
        {state.text}
      </p>

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Playback">
        <button type="button" className={btn} onClick={() => setFrame(0)} disabled={k === 0} aria-label="Back to the start">
          <SkipBack className="h-3.5 w-3.5" />
        </button>
        <button type="button" className={btn} onClick={() => (k >= last ? (setFrame(0), setPlaying(true)) : setPlaying((p) => !p))} aria-pressed={playing}>
          {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />} {playing ? "Pause" : k >= last ? "Replay" : "Play"}
        </button>
        <button type="button" className={btn} onClick={() => setFrame((f) => Math.min(last, Math.min(f, last) + 1))} disabled={k >= last} aria-label="Next step">
          <SkipForward className="h-3.5 w-3.5" />
        </button>
        <span className="figure text-xs text-muted-foreground">
          {k}/{last}
        </span>
        <label className="ml-auto flex items-center gap-1.5 text-xs text-muted-foreground">
          Speed
          <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} className="h-8 rounded-md border bg-card px-1.5 text-xs text-foreground">
            {[0.5, 1, 2, 4].map((s) => (
              <option key={s} value={s}>
                {s}×
              </option>
            ))}
          </select>
        </label>
      </div>

      {choices && (
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={spec.kind === "sort" ? "Algorithm" : "Search"}>
          {choices.map((a) => (
            <button
              key={a}
              type="button"
              role="radio"
              aria-checked={algorithm === a}
              onClick={() => change(() => setAlgorithm(a))}
              className={cn("rounded-full border px-3 py-1 text-xs font-medium transition-colors", algorithm === a ? "border-primary bg-accent text-accent-foreground" : "text-muted-foreground hover:text-foreground")}
            >
              {spec.kind === "search" ? a.toUpperCase() : a + " sort"}
            </button>
          ))}
          {spec.kind === "sort" && (
            <button
              type="button"
              onClick={() => change(() => setArray((a) => [...a].sort(() => Math.random() - 0.5)))}
              className="rounded-full border border-dashed px-3 py-1 text-xs text-muted-foreground hover:text-foreground"
            >
              Shuffle
            </button>
          )}
        </div>
      )}

      {spec.params.length > 0 && (
        <div className="space-y-2.5">
          {spec.params.map((p) => {
            const v = values[p.name] ?? p.value;
            return (
              <div key={p.name} className="space-y-0.5">
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <label htmlFor={"sim-" + p.name} className="text-muted-foreground">
                    {p.label || p.name}
                  </label>
                  <span className="figure text-foreground">{fmt(Number(v.toFixed(6)))}</span>
                </div>
                <input
                  id={"sim-" + p.name}
                  type="range"
                  min={p.min}
                  max={p.max}
                  step={p.step}
                  value={v}
                  onChange={(e) => change(() => setValues((o) => ({ ...o, [p.name]: Number(e.target.value) })))}
                  className="slider w-full"
                />
              </div>
            );
          })}
          <button type="button" onClick={() => change(() => setValues(compiled.defaults))} className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground">
            <RotateCcw className="h-3 w-3" /> Reset
          </button>
        </div>
      )}
    </div>
  );
}
