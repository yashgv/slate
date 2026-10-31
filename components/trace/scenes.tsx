"use client";

/**
 * Trace's interactive scenes: trusted components driven by a validated scene
 * spec (lib/trace/schema.ts TraceScene). Every value on screen is computed in
 * the browser from the spec's expressions with lib/math's evaluator (never
 * JavaScript eval), so moving a slider is instant and needs no model call and
 * no render. Each scene states in words what the picture shows, for screen
 * readers and for anyone who would rather read it.
 */
import * as React from "react";
import { Tex } from "@/components/math/Tex";
import { evaluate, newEnv } from "@/lib/math/evaluate";
import { parsePlain } from "@/lib/math/parse";
import type { TraceScene } from "@/lib/trace/schema";
import { cn } from "@/lib/utils";

const C = { sky: "#7dd3fc", amber: "#fbbf24", rose: "#f472b6", green: "#4ade80", violet: "#a78bfa", ink: "#e6ecf2" };

/** A compiled expression: env -> number, NaN outside its domain. Bounded work per call. */
function useFn(plain: string | null) {
  return React.useMemo(() => {
    if (!plain) return null;
    try {
      const node = parsePlain(plain);
      return (env: Record<string, number>) => {
        try {
          const v = evaluate(node, newEnv(env, {}, 20_000));
          return Number.isFinite(v) ? v : NaN;
        } catch {
          return NaN;
        }
      };
    } catch {
      return null;
    }
  }, [plain]);
}

const fmt = (v: number, d = 2) => (Number.isFinite(v) ? String(Number(v.toFixed(d))) : "undefined");

function Slider({ id, label, value, min, max, step = 0.01, onChange, color = C.sky }: {
  id: string; label: React.ReactNode; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; color?: string;
}) {
  return (
    <div className="flex items-center gap-3">
      <label htmlFor={id} className="shrink-0 text-sm text-muted-foreground">{label}</label>
      <input
        id={id} type="range" min={min} max={max} step={step} value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="slider min-w-0 flex-1" style={{ ["--thumb" as string]: color }}
      />
      <output htmlFor={id} className="figure w-14 text-right text-sm">{fmt(value)}</output>
    </div>
  );
}

function Frame({ children, caption }: { children: React.ReactNode; caption: string }) {
  return (
    <figure className="space-y-3">
      <div className="overflow-hidden rounded-xl border border-white/[0.06] bg-[#0f141a] p-3 text-[#e6ecf2]">{children}</div>
      <figcaption className="sr-only" aria-live="polite">{caption}</figcaption>
    </figure>
  );
}

// ---------------------------------------------------------------------------
// Plot helpers
// ---------------------------------------------------------------------------

const W = 480;
const H = 260;
const PAD = 30;

function yRange(fns: ((x: number) => number)[], lo: number, hi: number): [number, number] {
  const ys: number[] = [];
  for (const f of fns) for (let i = 0; i <= 120; i++) {
    const y = f(lo + ((hi - lo) * i) / 120);
    if (Number.isFinite(y)) ys.push(y);
  }
  if (!ys.length) return [-1, 1];
  ys.sort((a, b) => a - b);
  let a = ys[Math.floor(ys.length * 0.02)];
  let b = ys[Math.ceil(ys.length * 0.98) - 1];
  if (a > 0 && a < 0.4 * b) a = 0;
  if (b < 0 && b > 0.4 * a) b = 0;
  if (b - a < 1e-6) return [a - 1, b + 1];
  const pad = (b - a) * 0.1;
  return [a - pad, b + pad];
}

function makeScale(lo: number, hi: number, ylo: number, yhi: number) {
  return {
    X: (x: number) => PAD + ((x - lo) / (hi - lo)) * (W - 2 * PAD),
    Y: (y: number) => H - PAD - ((y - ylo) / (yhi - ylo)) * (H - 2 * PAD),
  };
}

function path(f: (x: number) => number, lo: number, hi: number, s: ReturnType<typeof makeScale>, ylo: number, yhi: number) {
  let d = "";
  let pen = false;
  const span = yhi - ylo;
  for (let i = 0; i <= 240; i++) {
    const x = lo + ((hi - lo) * i) / 240;
    const y = f(x);
    if (!Number.isFinite(y) || y < ylo - span || y > yhi + span) {
      pen = false;
      continue;
    }
    d += (pen ? "L" : "M") + s.X(x).toFixed(1) + " " + s.Y(y).toFixed(1);
    pen = true;
  }
  return d;
}

function Axes({ s, lo, hi, ylo, yhi }: { s: ReturnType<typeof makeScale>; lo: number; hi: number; ylo: number; yhi: number }) {
  const x0 = Math.min(Math.max(0, lo), hi);
  const y0 = Math.min(Math.max(0, ylo), yhi);
  return (
    <g stroke={C.ink} strokeOpacity="0.35" strokeWidth="1.2">
      <line x1={s.X(lo)} y1={s.Y(y0)} x2={s.X(hi)} y2={s.Y(y0)} />
      <line x1={s.X(x0)} y1={s.Y(ylo)} x2={s.X(x0)} y2={s.Y(yhi)} />
    </g>
  );
}

// ---------------------------------------------------------------------------
// Area model: (x + p)(x + q) as tiles
// ---------------------------------------------------------------------------

function AreaModel({ scene }: { scene: Extract<TraceScene, { kind: "area-model" }> }) {
  const { p, q, student } = scene;
  const [x, setX] = React.useState(scene.x.value);
  const side = 210;
  const k = side / (scene.x.max + Math.max(p, q));
  const xw = x * k;
  const pw = p * k;
  const qw = q * k;
  const total = (x + p) * (x + q);
  // Which tiles the learner's answer accounts for, from its coefficients.
  const crossNeeded = p + q;
  const crossHave = student ? student.x : crossNeeded;
  const tiles = [
    { key: "x2", x: 0, y: 0, w: xw, h: xw, color: C.sky, label: "x²", value: x * x, counted: !student || Math.abs(student.x2 - 1) < 1e-9 },
    { key: "xq", x: xw, y: 0, w: qw, h: xw, color: C.amber, label: q + "x", value: q * x, counted: crossHave >= q - 1e-9 },
    { key: "px", x: 0, y: xw, w: xw, h: pw, color: C.amber, label: p + "x", value: p * x, counted: crossHave >= crossNeeded - 1e-9 },
    { key: "pq", x: xw, y: xw, w: qw, h: pw, color: C.rose, label: String(p * q), value: p * q, counted: !student || Math.abs(student.c - p * q) < 1e-9 },
  ];
  const yours = student ? student.x2 * x * x + student.x * x + student.c : total;
  const missing = tiles.filter((t) => !t.counted);
  const label = p === q ? "(x + " + p + ")^2" : "(x + " + p + ")(x + " + q + ")";
  return (
    <Frame caption={`At x = ${fmt(x)}, ${label} is an area of ${fmt(total)}.` + (student ? ` Your expression gives ${fmt(yours)}; the difference is ${fmt(total - yours)}.` : "")}>
      <div className="grid items-center gap-4 sm:grid-cols-[auto_1fr]">
        <svg viewBox={`-28 -22 ${side + 60} ${side + 50}`} className="mx-auto h-auto w-full max-w-[17rem]" role="img" aria-label={"Area model of " + label}>
          {tiles.map((t) => (
            <g key={t.key}>
              <rect
                x={t.x} y={t.y} width={Math.max(0, t.w)} height={Math.max(0, t.h)} rx="3"
                fill={t.color} fillOpacity={t.counted ? 0.28 : 0.05}
                stroke={t.counted ? t.color : C.rose} strokeWidth={t.counted ? 1.5 : 2.2} strokeDasharray={t.counted ? undefined : "6 4"}
              />
              {t.w > 26 && t.h > 18 && (
                <text x={t.x + t.w / 2} y={t.y + t.h / 2 + 4} textAnchor="middle" fontSize="13" fill={C.ink} className="font-mono">{t.label}</text>
              )}
            </g>
          ))}
          <text x={xw / 2} y={-8} textAnchor="middle" fontSize="12" fill={C.sky} className="font-mono">x</text>
          <text x={xw + qw / 2} y={-8} textAnchor="middle" fontSize="12" fill={C.amber} className="font-mono">{q}</text>
          <text x={-10} y={xw / 2 + 4} textAnchor="end" fontSize="12" fill={C.sky} className="font-mono">x</text>
          <text x={-10} y={xw + pw / 2 + 4} textAnchor="end" fontSize="12" fill={C.amber} className="font-mono">{p}</text>
        </svg>
        <div className="space-y-3 text-sm">
          <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5">
            <dt className="text-muted-foreground"><Tex>{label.replace(/\^2/, "^2")}</Tex> <span className="text-xs">(whole square)</span></dt>
            <dd className="figure text-right">{fmt(total)}</dd>
            {student && (
              <>
                <dt className="text-muted-foreground">Your answer</dt>
                <dd className="figure text-right text-rose">{fmt(yours)}</dd>
                <dt className="text-muted-foreground">Gap</dt>
                <dd className="figure text-right">{fmt(total - yours)}</dd>
              </>
            )}
          </dl>
          {missing.length > 0 && (
            <p className="rounded-lg border border-rose/30 bg-rose/[0.06] px-3 py-2 text-[13px]">
              Dashed tiles are missing from your answer: {missing.map((t) => t.label).join(" + ")} = <span className="figure">{fmt(missing.reduce((s, t) => s + t.value, 0))}</span> at this x.
            </p>
          )}
        </div>
      </div>
      <div className="mt-3">
        <Slider id="area-x" label={<Tex>x</Tex>} value={x} min={scene.x.min} max={scene.x.max} onChange={setX} />
      </div>
    </Frame>
  );
}

// ---------------------------------------------------------------------------
// Curve compare: the original against the learner's step
// ---------------------------------------------------------------------------

function CurveCompare({ scene }: { scene: Extract<TraceScene, { kind: "curve-compare" }> }) {
  const f = useFn(scene.correct);
  const g = useFn(scene.student);
  const [x, setX] = React.useState(scene.x.value);
  const v = scene.variable;
  const at = (fn: typeof f, t: number) => (fn ? fn({ ...scene.fixed, [v]: t }) : NaN);
  const lo = scene.x.min;
  const hi = scene.x.max;
  const [ylo, yhi] = React.useMemo(() => yRange([(t) => at(f, t), ...(g ? [(t: number) => at(g, t)] : [])], lo, hi), [f, g]); // eslint-disable-line react-hooks/exhaustive-deps
  const s = makeScale(lo, hi, ylo, yhi);
  const fx = at(f, x);
  const gx = at(g, x);
  return (
    <Frame caption={`At ${v} = ${fmt(x)} the original expression is ${fmt(fx)}` + (g ? `; your step gives ${fmt(gx)}.` : ".")}>
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label="The original expression and your step, plotted">
        <Axes s={s} lo={lo} hi={hi} ylo={ylo} yhi={yhi} />
        {f && <path d={path((t) => at(f, t), lo, hi, s, ylo, yhi)} stroke={C.sky} strokeWidth="3" fill="none" />}
        {g && <path d={path((t) => at(g, t), lo, hi, s, ylo, yhi)} stroke={C.rose} strokeWidth="2.4" strokeDasharray="7 5" fill="none" />}
        {Number.isFinite(fx) && Number.isFinite(gx) && <line x1={s.X(x)} y1={s.Y(fx)} x2={s.X(x)} y2={s.Y(gx)} stroke={C.amber} strokeWidth="2" />}
        {Number.isFinite(fx) && <circle cx={s.X(x)} cy={s.Y(fx)} r="5" fill={C.sky} />}
        {Number.isFinite(gx) && <circle cx={s.X(x)} cy={s.Y(gx)} r="5" fill={C.rose} />}
      </svg>
      <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
        <p className="flex items-center gap-2"><span className="h-0.5 w-5 rounded bg-sky-300" aria-hidden="true" /> <Tex>{scene.correctLatex}</Tex> <span className="figure ml-auto">{fmt(fx)}</span></p>
        {g && <p className="flex items-center gap-2"><span className="h-0.5 w-5 border-t-2 border-dashed border-rose" aria-hidden="true" /> <Tex>{scene.studentLatex ?? ""}</Tex> <span className="figure ml-auto text-rose">{fmt(gx)}</span></p>}
      </div>
      <div className="mt-3">
        <Slider id="cmp-x" label={<Tex>{v}</Tex>} value={x} min={lo} max={hi} onChange={setX} />
      </div>
    </Frame>
  );
}

// ---------------------------------------------------------------------------
// Tangent compare: the true slope, the learner's, and the chain rule's parts
// ---------------------------------------------------------------------------

function TangentCompare({ scene }: { scene: Extract<TraceScene, { kind: "tangent-compare" }> }) {
  const f = useFn(scene.f);
  const df = useFn(scene.derivative);
  const ds = useFn(scene.student);
  const inner = useFn(scene.chain?.inner ?? null);
  const dinner = useFn(scene.chain?.innerDerivative ?? null);
  const outer = useFn(scene.chain?.outerAtInner ?? null);
  const v = scene.variable;
  const [x, setX] = React.useState(scene.x.value);
  const lo = scene.x.min;
  const hi = scene.x.max;
  const F = (t: number) => (f ? f({ [v]: t }) : NaN);
  const [ylo, yhi] = React.useMemo(() => yRange([F], lo, hi), [f]); // eslint-disable-line react-hooks/exhaustive-deps
  const s = makeScale(lo, hi, ylo, yhi);
  const y0 = F(x);
  const m = df ? df({ [v]: x }) : NaN;
  const mStudent = ds ? ds({ [v]: x }) : NaN;
  const len = (hi - lo) * 0.22;
  const seg = (slope: number) => ({ x1: s.X(x - len), y1: s.Y(y0 - slope * len), x2: s.X(x + len), y2: s.Y(y0 + slope * len) });
  const u = inner ? inner({ [v]: x }) : NaN;
  const du = dinner ? dinner({ [v]: x }) : NaN;
  const gu = outer ? outer({ [v]: x }) : NaN;
  return (
    <Frame caption={`At ${v} = ${fmt(x)} the curve's slope is ${fmt(m)}` + (ds ? `; your derivative gives ${fmt(mStudent)}.` : ".") + (scene.chain ? ` The inside u = ${fmt(u)} changes at ${fmt(du)}, the outside at ${fmt(gu)}; ${fmt(gu)} times ${fmt(du)} is ${fmt(gu * du)}.` : "")}>
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label="The curve, its tangent, and the slope your formula predicts">
        <defs><clipPath id="tc-clip"><rect x={PAD} y={PAD - 10} width={W - 2 * PAD} height={H - 2 * PAD + 20} /></clipPath></defs>
        <Axes s={s} lo={lo} hi={hi} ylo={ylo} yhi={yhi} />
        <g clipPath="url(#tc-clip)">
          {f && <path d={path(F, lo, hi, s, ylo, yhi)} stroke={C.sky} strokeWidth="3" fill="none" />}
          {Number.isFinite(m) && Number.isFinite(y0) && <line {...seg(m)} stroke={C.green} strokeWidth="2.6" strokeLinecap="round" />}
          {Number.isFinite(mStudent) && Number.isFinite(y0) && <line {...seg(mStudent)} stroke={C.rose} strokeWidth="2.2" strokeDasharray="7 5" strokeLinecap="round" />}
        </g>
        {Number.isFinite(y0) && <circle cx={s.X(x)} cy={s.Y(y0)} r="5.5" fill="#fff" />}
      </svg>
      <div className="mt-3 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
        <p className="flex items-center gap-2"><span className="h-0.5 w-5 rounded bg-success" aria-hidden="true" /> True slope <span className="figure ml-auto">{fmt(m, 3)}</span></p>
        {ds && <p className="flex items-center gap-2"><span className="h-0.5 w-5 border-t-2 border-dashed border-rose" aria-hidden="true" /> Your formula <span className="figure ml-auto text-rose">{fmt(mStudent, 3)}</span></p>}
      </div>
      {scene.chain && (
        <div className="mt-3 rounded-lg border border-white/[0.06] bg-white/[0.02] p-3 text-sm">
          <p className="mb-2 text-xs uppercase tracking-[0.12em] text-muted-foreground">Chain rule, at this point</p>
          <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5">
            <dt>inside <Tex>{"u = " + scene.chain.innerLatex}</Tex></dt><dd className="figure text-right">{fmt(u, 3)}</dd>
            <dt>rate of the inside, <Tex>{"du/d" + v}</Tex></dt><dd className="figure text-right" style={{ color: C.amber }}>{fmt(du, 3)}</dd>
            <dt>rate of the outside, <Tex>{scene.chain.outerLatex}</Tex></dt><dd className="figure text-right" style={{ color: C.violet }}>{fmt(gu, 3)}</dd>
            <dt className="border-t border-white/[0.06] pt-1.5">product of the two rates = slope</dt><dd className="figure border-t border-white/[0.06] pt-1.5 text-right" style={{ color: C.green }}>{fmt(gu * du, 3)}</dd>
          </dl>
        </div>
      )}
      <div className="mt-3">
        <Slider id="tan-x" label={<Tex>{v}</Tex>} value={x} min={lo} max={hi} onChange={setX} />
      </div>
    </Frame>
  );
}

// ---------------------------------------------------------------------------
// Value ladder: an expression computed in order
// ---------------------------------------------------------------------------

function ValueLadder({ scene }: { scene: Extract<TraceScene, { kind: "value-ladder" }> }) {
  const [x, setX] = React.useState(scene.x.value);
  const fns = scene.steps.map((st) => st.plain);
  const compiled = React.useMemo(() => fns.map((p) => {
    try {
      const n = parsePlain(p);
      return (env: Record<string, number>) => {
        try {
          return evaluate(n, newEnv(env, {}, 20_000));
        } catch {
          return NaN;
        }
      };
    } catch {
      return () => NaN;
    }
  }), [fns.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps
  const values = compiled.map((f) => f({ [scene.variable]: x }));
  return (
    <Frame caption={scene.steps.map((st, i) => `step ${i + 1} is ${fmt(values[i])}`).join(", ")}>
      <ol className="space-y-1.5">
        {scene.steps.map((st, i) => (
          <li key={i} className={cn("flex items-center gap-3 rounded-lg px-3 py-2", i === scene.steps.length - 1 ? "bg-sky-300/10" : "bg-white/[0.02]")}>
            <span className="figure w-5 text-xs text-muted-foreground">{i + 1}</span>
            <Tex className="min-w-0 truncate">{st.latex}</Tex>
            <span className="figure ml-auto">{fmt(values[i], 4)}</span>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-xs text-muted-foreground">Computed innermost first: powers before multiplication, multiplication before addition.</p>
      <div className="mt-3">
        <Slider id="ladder-x" label={<Tex>{scene.variable}</Tex>} value={x} min={scene.x.min} max={scene.x.max} step={0.5} onChange={setX} />
      </div>
    </Frame>
  );
}

export function TraceSceneView({ scene }: { scene: TraceScene }) {
  switch (scene.kind) {
    case "area-model": return <AreaModel scene={scene} />;
    case "curve-compare": return <CurveCompare scene={scene} />;
    case "tangent-compare": return <TangentCompare scene={scene} />;
    case "value-ladder": return <ValueLadder scene={scene} />;
  }
}
