"use client";

import * as React from "react";
import { RotateCcw } from "lucide-react";
import { Tex } from "@/components/math/Tex";
import { SimCanvas, type SimState } from "@/components/lab/SimCanvas";
import { compileInteractive, riemannSum, simpsonIntegral, slopeAt, type Compiled, type Values } from "@/lib/interactive";
import { fmt } from "@/lib/math/checks";
import type { Interactive } from "@/lib/schema";

const W = 640;
const H = 400;
const PAD = 34;

function luma(hex: string) {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const n = parseInt(full, 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}

/** Round tick steps (1, 2, 5 × 10^k) for about `count` ticks across [a, b]. */
function ticks(a: number, b: number, count = 6) {
  const raw = (b - a) / count;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(a / step) * step; v <= b + 1e-9; v += step) out.push(Math.abs(v) < 1e-12 ? 0 : v);
  return out;
}

/** y-range that shows the curve: robust to poles (2nd-98th percentile), always including 0 when close. */
function fitY(ys: number[]): [number, number] {
  const finite = ys.filter(Number.isFinite).sort((a, b) => a - b);
  if (!finite.length) return [-1, 1];
  let lo = finite[Math.floor(finite.length * 0.02)];
  let hi = finite[Math.ceil(finite.length * 0.98) - 1];
  if (lo > 0 && lo < (hi - lo) * 0.6) lo = 0;
  if (hi < 0 && -hi < (hi - lo) * 0.6) hi = 0;
  if (hi - lo < 1e-9) {
    lo -= 1;
    hi += 1;
  }
  const pad = (hi - lo) * 0.12;
  return [lo - pad, hi + pad];
}

function Slider({ p, value, onChange, color }: { p: Interactive["params"][number]; value: number; onChange: (v: number) => void; color: string }) {
  const id = "param-" + p.name;
  return (
    <div className="space-y-0.5">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <label htmlFor={id} className="text-muted-foreground">
          <span className="font-mono text-foreground">{p.name}</span>
          {p.label && p.label !== p.name ? " · " + p.label : ""}
        </label>
        <span className="figure text-foreground">{fmt(Number(value.toFixed(6)))}</span>
      </div>
      <input
        id={id}
        type="range"
        min={p.min}
        max={p.max}
        step={p.step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="slider w-full"
        style={{ ["--thumb" as string]: color }}
      />
    </div>
  );
}

function Readout({ label, value, tex }: { label: string; value: string; tex?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-border/50 py-1 text-xs last:border-0">
      <span className="text-muted-foreground">{tex ? <Tex>{label}</Tex> : label}</span>
      <span className="figure">{value}</span>
    </div>
  );
}

type CanvasProps = { spec: Interactive; colors: string[]; background: string; onState?: (s: SimState) => void };

/**
 * The live model of a scene or a lab. Mathematics (function, riemann, matrix)
 * is drawn here; the step-through simulations (descent, sort, search) by
 * SimCanvas. Both report what they show, in words, through onState.
 */
export function InteractiveCanvas(props: CanvasProps) {
  const { spec } = props;
  const compiled = React.useMemo(() => {
    try {
      return compileInteractive(spec);
    } catch {
      return null;
    }
  }, [spec]);
  if (spec.kind === "descent" || spec.kind === "sort" || spec.kind === "search") return <SimCanvas {...props} />;
  if (!compiled) {
    return <p className="text-sm text-muted-foreground">This interactive model could not be built.</p>;
  }
  return <MathCanvas {...props} compiled={compiled} />;
}

/** Why the picture responds as it does, per kind: the reason beside "what changed". */
function reason(spec: Interactive): string {
  if (spec.kind === "matrix") return "The determinant is the factor every area is scaled by; a negative one means the plane is flipped over, and 0 means it is squashed onto a line.";
  if (spec.kind === "riemann") return "Each rectangle misses or overshoots a sliver of its strip. Thinner strips miss less, so the sum closes in on the exact area as the count grows.";
  if (spec.secant) return "The secant's slope is rise over run between two points of the curve. As h shrinks the two points merge and the slope settles on the tangent's slope, the derivative.";
  if (spec.tangent) return "The tangent's slope is the derivative at the point: positive where the curve rises, negative where it falls, zero where it turns.";
  return "Every parameter is part of the formula, so changing one moves every point of the curve at once.";
}

function MathCanvas({ spec, colors, background, onState, compiled }: CanvasProps & { compiled: Compiled }) {
  const [values, setValues] = React.useState<Values>(compiled.defaults);
  React.useEffect(() => setValues(compiled.defaults), [compiled]);

  const light = luma(background) > 0.55;
  const ink = light ? "rgba(15,20,26," : "rgba(230,236,242,";
  const [cCurve, cTan, cSec, cArea] = [colors[0], colors[1] ?? colors[0], colors[2] ?? colors[0], colors[3] ?? colors[0]];
  const set = (k: string, v: number) => setValues((o) => ({ ...o, [k]: v }));
  const paramColor = (name: string) =>
    name === spec.point ? cSec : name === spec.secant ? cSec : name === spec.n ? cArea : cCurve;

  let svg: React.ReactNode;
  let readouts: React.ReactNode;
  let summary = "";

  if (spec.kind === "matrix") {
    const [a, b, c, d] = spec.matrix!.map((e) => compiled.value(e, values));
    const xr: [number, number] = [-5, 5];
    const yr: [number, number] = [-(5 * (H - 2 * PAD)) / (W - 2 * PAD), (5 * (H - 2 * PAD)) / (W - 2 * PAD)];
    const sx = (x: number) => PAD + ((x - xr[0]) / (xr[1] - xr[0])) * (W - 2 * PAD);
    const sy = (y: number) => H - PAD - ((y - yr[0]) / (yr[1] - yr[0])) * (H - 2 * PAD);
    const T = (x: number, y: number): [number, number] => [a * x + b * y, c * x + d * y];
    const line = (p: [number, number], q: [number, number], color: string, w: number, dash?: string, key?: string) => (
      <line key={key} x1={sx(p[0])} y1={sy(p[1])} x2={sx(q[0])} y2={sy(q[1])} stroke={color} strokeWidth={w} strokeDasharray={dash} />
    );
    const grid: React.ReactNode[] = [];
    for (let k = -8; k <= 8; k++) {
      grid.push(line([k, -8], [k, 8], ink + "0.06)", 1, undefined, "gx" + k), line([-8, k], [8, k], ink + "0.06)", 1, undefined, "gy" + k));
      grid.push(line(T(k, -8), T(k, 8), cCurve + "55", 1, undefined, "tx" + k), line(T(-8, k), T(8, k), cCurve + "55", 1, undefined, "ty" + k));
    }
    const det = a * d - b * c;
    const tr = a + d;
    const disc = tr * tr - 4 * det;
    const eig: { l: number; v: [number, number] }[] = [];
    if (disc >= 0) {
      for (const l of disc === 0 ? [tr / 2] : [(tr + Math.sqrt(disc)) / 2, (tr - Math.sqrt(disc)) / 2]) {
        const v: [number, number] = Math.abs(b) > 1e-9 ? [b, l - a] : Math.abs(c) > 1e-9 ? [l - d, c] : l === a ? [1, 0] : [0, 1];
        const n = Math.hypot(...v) || 1;
        eig.push({ l, v: [v[0] / n, v[1] / n] });
      }
    }
    const arrow = (v: [number, number], color: string, label: string) => {
      const [x, y] = [sx(v[0]), sy(v[1])];
      const ang = Math.atan2(y - sy(0), x - sx(0));
      const head = 9;
      return (
        <g key={label}>
          <line x1={sx(0)} y1={sy(0)} x2={x} y2={y} stroke={color} strokeWidth={3} strokeLinecap="round" />
          <path d={`M${x},${y} L${x - head * Math.cos(ang - 0.4)},${y - head * Math.sin(ang - 0.4)} L${x - head * Math.cos(ang + 0.4)},${y - head * Math.sin(ang + 0.4)} Z`} fill={color} />
        </g>
      );
    };
    const sq = [T(0, 0), T(1, 0), T(1, 1), T(0, 1)];
    svg = (
      <>
        {grid}
        {line([-8, 0], [8, 0], ink + "0.35)", 1.2, undefined, "ax")}
        {line([0, -8], [0, 8], ink + "0.35)", 1.2, undefined, "ay")}
        <polygon points={sq.map(([x, y]) => sx(x) + "," + sy(y)).join(" ")} fill={cArea + "40"} stroke={cArea} strokeWidth={1.5} />
        {eig.map((e, i) => line([-8 * e.v[0], -8 * e.v[1]], [8 * e.v[0], 8 * e.v[1]], cTan, 1.5, "6 5", "eig" + i))}
        {arrow(T(1, 0), cTan, "i")}
        {arrow(T(0, 1), cSec, "j")}
      </>
    );
    readouts = (
      <>
        <div className="mb-1.5 flex justify-center">
          <Tex display>{`M = \\begin{pmatrix} ${fmt(+a.toFixed(3))} & ${fmt(+b.toFixed(3))} \\\\ ${fmt(+c.toFixed(3))} & ${fmt(+d.toFixed(3))} \\end{pmatrix}`}</Tex>
        </div>
        <Readout label="\det M \;(\text{area scale})" value={fmt(+det.toFixed(4))} tex />
        <Readout label="\operatorname{tr} M" value={fmt(+tr.toFixed(4))} tex />
        <Readout
          label="eigenvalues"
          value={eig.length ? eig.map((e) => fmt(+e.l.toFixed(4))).join(", ") : "complex (rotation)"}
        />
      </>
    );
    summary = `The plane under the matrix with rows ${fmt(a)}, ${fmt(b)} and ${fmt(c)}, ${fmt(d)}; determinant ${fmt(+det.toFixed(3))}.`;
  } else {
    const f = (x: number) => compiled.f(x, values);
    const [x0, x1] = spec.x;
    const N = 480;
    const xs = Array.from({ length: N + 1 }, (_, i) => x0 + ((x1 - x0) * i) / N);
    const ys = xs.map(f);
    const [y0, y1] = spec.y ?? fitY(ys);
    const sx = (x: number) => PAD + ((x - x0) / (x1 - x0)) * (W - 2 * PAD);
    const sy = (y: number) => H - PAD - ((y - y0) / (y1 - y0)) * (H - 2 * PAD);
    const inside = (y: number) => Number.isFinite(y) && y > y0 - (y1 - y0) * 2 && y < y1 + (y1 - y0) * 2;

    let d = "";
    let pen = false;
    for (let i = 0; i <= N; i++) {
      const y = ys[i];
      const jump = i > 0 && Number.isFinite(ys[i - 1]) && Math.abs(y - ys[i - 1]) > (y1 - y0) * 1.5;
      if (!inside(y) || jump) {
        pen = false;
        if (!inside(y)) continue;
      }
      d += (pen ? "L" : "M") + sx(xs[i]).toFixed(1) + "," + sy(y).toFixed(1);
      pen = true;
    }

    const gridX = ticks(x0, x1);
    const gridY = ticks(y0, y1, 5);
    const axisY = y0 <= 0 && y1 >= 0 ? sy(0) : H - PAD;
    const axisX = x0 <= 0 && x1 >= 0 ? sx(0) : PAD;
    const frame = (
      <>
        {gridX.map((t) => (
          <g key={"x" + t}>
            <line x1={sx(t)} y1={PAD - 8} x2={sx(t)} y2={H - PAD} stroke={ink + "0.07)"} />
            <text x={sx(t)} y={Math.min(H - 6, axisY + 15)} textAnchor="middle" fontSize="11" fill={ink + "0.55)"} className="figure">
              {fmt(+t.toPrecision(4))}
            </text>
          </g>
        ))}
        {gridY.map((t) => (
          <g key={"y" + t}>
            <line x1={PAD} y1={sy(t)} x2={W - PAD} y2={sy(t)} stroke={ink + "0.07)"} />
            {t !== 0 && (
              <text x={Math.max(14, axisX - 6)} y={sy(t) + 4} textAnchor="end" fontSize="11" fill={ink + "0.55)"} className="figure">
                {fmt(+t.toPrecision(4))}
              </text>
            )}
          </g>
        ))}
        <line x1={PAD} y1={axisY} x2={W - PAD} y2={axisY} stroke={ink + "0.4)"} strokeWidth={1.2} />
        <line x1={axisX} y1={PAD - 8} x2={axisX} y2={H - PAD} stroke={ink + "0.4)"} strokeWidth={1.2} />
      </>
    );

    if (spec.kind === "riemann") {
      const a = compiled.value(spec.bounds![0], values);
      const b = compiled.value(spec.bounds![1], values);
      const n = Math.max(1, Math.min(400, Math.round(compiled.value(spec.n, values))));
      const w = (b - a) / n;
      const rects = Array.from({ length: n }, (_, i) => {
        const xl = a + i * w;
        const h = f(xl);
        if (!Number.isFinite(h)) return null;
        const top = sy(Math.max(h, 0));
        const bottom = sy(Math.min(h, 0));
        return (
          <rect key={i} x={sx(xl)} y={top} width={Math.max(0.5, sx(xl + w) - sx(xl))} height={Math.max(0, bottom - top)} fill={cArea + "4d"} stroke={cArea} strokeWidth={n > 80 ? 0 : 1} />
        );
      });
      const S = riemannSum(f, a, b, n);
      const I = simpsonIntegral(f, a, b);
      svg = (
        <>
          {frame}
          {rects}
          <path d={d} fill="none" stroke={cCurve} strokeWidth={2.6} strokeLinejoin="round" />
        </>
      );
      readouts = (
        <>
          <Readout label={`S_{${n}} \\;(\\text{left sum})`} value={fmt(+S.toFixed(6))} tex />
          <Readout label={`\\int_{${fmt(+a.toFixed(3))}}^{${fmt(+b.toFixed(3))}} f\\,dx`} value={fmt(+I.toFixed(6))} tex />
          <Readout label="difference" value={fmt(+(S - I).toFixed(6))} />
        </>
      );
      summary = `${n} rectangles under y = ${spec.expr} from ${fmt(a)} to ${fmt(b)}: sum ${fmt(+S.toFixed(4))}, integral ${fmt(+I.toFixed(4))}.`;
    } else {
      const xp = spec.point ? compiled.value(spec.point, values) : NaN;
      const yp = f(xp);
      const has = Number.isFinite(xp) && Number.isFinite(yp);
      const m = has ? slopeAt(f, xp) : NaN;
      const h = spec.secant ? compiled.value(spec.secant, values) : NaN;
      const yq = f(xp + h);
      const hasSec = has && Number.isFinite(h) && Math.abs(h) > 1e-12 && Number.isFinite(yq);
      const ms = hasSec ? (yq - yp) / h : NaN;
      const through = (slope: number, color: string, key: string, w = 2) => (
        <line key={key} x1={sx(x0)} y1={sy(yp + slope * (x0 - xp))} x2={sx(x1)} y2={sy(yp + slope * (x1 - xp))} stroke={color} strokeWidth={w} />
      );
      svg = (
        <>
          {frame}
          <path d={d} fill="none" stroke={cCurve} strokeWidth={2.6} strokeLinejoin="round" />
          {has && spec.tangent && Number.isFinite(m) && through(m, cTan, "tan")}
          {hasSec && through(ms, cSec, "sec", 1.6)}
          {hasSec && <circle cx={sx(xp + h)} cy={sy(yq)} r={4.5} fill={cSec} />}
          {has && (
            <>
              <line x1={sx(xp)} y1={sy(yp)} x2={sx(xp)} y2={axisY} stroke={cSec} strokeOpacity={0.4} strokeDasharray="3 4" />
              <circle cx={sx(xp)} cy={sy(yp)} r={6} fill={cSec} stroke={background} strokeWidth={2} />
            </>
          )}
        </>
      );
      readouts = (
        <>
          {has && <Readout label="x" value={fmt(+xp.toFixed(4))} tex />}
          {has && <Readout label="f(x)" value={fmt(+yp.toFixed(5))} tex />}
          {has && spec.tangent && <Readout label="f'(x) \;(\text{tangent slope})" value={fmt(+m.toFixed(5))} tex />}
          {hasSec && <Readout label="\frac{f(x+h)-f(x)}{h}" value={fmt(+ms.toFixed(5))} tex />}
        </>
      );
      summary =
        `Graph of y = ${spec.expr}` +
        (has ? `, point at x = ${fmt(+xp.toFixed(3))}` : "") +
        (has && spec.tangent ? `, tangent slope ${fmt(+m.toFixed(3))}` : "") +
        (hasSec ? `, secant slope ${fmt(+ms.toFixed(3))}` : "") +
        ".";
    }
  }

  React.useEffect(() => {
    onState?.({ text: summary, why: reason(spec) });
  }, [summary, spec, onState]);

  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-xl border" style={{ background }}>
        <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={summary}>
          {svg}
        </svg>
      </div>
      <p className="sr-only" aria-live="polite">
        {summary}
      </p>
      {spec.kind !== "matrix" && <p className="font-mono text-xs text-muted-foreground">y = {spec.expr}</p>}
      {spec.params.length > 0 && (
        <div className="space-y-2.5">
          {spec.params.map((p) => (
            <Slider key={p.name} p={p} value={values[p.name] ?? p.value} onChange={(v) => set(p.name, v)} color={paramColor(p.name)} />
          ))}
          <button
            type="button"
            onClick={() => setValues(compiled.defaults)}
            className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
          >
            <RotateCcw className="h-3 w-3" /> Reset
          </button>
        </div>
      )}
      <div className="rounded-lg border bg-background/40 px-3 py-1.5">{readouts}</div>
    </div>
  );
}
