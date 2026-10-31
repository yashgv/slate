"use client";

import * as React from "react";
import { PageHeader } from "@/components/dashboard/Shell";
import { Tex } from "@/components/math/Tex";
import { TraceSceneView } from "@/components/trace/scenes";
import { toLatex } from "@/lib/math/symbolic";
import { diagnose } from "@/lib/trace/engine";
import { readExpression } from "@/lib/trace/input";
import { cn } from "@/lib/utils";

const MODES = [
  { id: "expand", label: "Expand", task: "Expand", example: "(x + 3)^2", what: "Drag x: the area of the square is always the sum of its four tiles." },
  { id: "slope", label: "Slope and chain rule", task: "Differentiate", example: "sin(x^2)", what: "Slide along the curve: the tangent's slope is the derivative there, and for a composition, the inside's rate times the outside's." },
  { id: "compare", label: "Is it equal?", task: "Simplify", example: "(x^2 - 1)/(x - 1)", what: "Compare an expression with its simplified form everywhere, not just at one value." },
  { id: "order", label: "Order of operations", task: "Evaluate", example: "3x^2 - 2x", what: "Move x, negative values included: each piece is computed in the order the expression is evaluated." },
] as const;

/**
 * Type a function and play with it: the same trusted scenes Trace uses, built
 * by the same engine, computed in the browser. No model call, no render.
 */
export default function ExplorePage() {
  const [mode, setMode] = React.useState<(typeof MODES)[number]["id"]>("expand");
  const m = MODES.find((x) => x.id === mode)!;
  const [expr, setExpr] = React.useState<string>(m.example);
  const deferred = React.useDeferredValue(expr);
  const read = React.useMemo(() => {
    try {
      return { latex: toLatex(readExpression(deferred)), error: null };
    } catch (e) {
      return { latex: null, error: (e as Error).message };
    }
  }, [deferred]);
  const d = React.useMemo(() => {
    if (!read.latex) return null;
    const problem = m.task + " " + deferred + (m.id === "order" ? " when x = 2" : "");
    return diagnose({ problem, attempt: "", confusing: "", note: "" });
  }, [deferred, read.latex, m]);

  return (
    <main id="main" className="mx-auto w-full max-w-4xl px-4 pb-20 pt-8 sm:px-8 lg:pt-12">
      <PageHeader title="Expression playground" description="Type an expression and drag it. Everything is computed as you move, right here." />
      <div className="mt-6 flex flex-wrap gap-2" role="tablist" aria-label="What to explore">
        {MODES.map((x) => (
          <button
            key={x.id} type="button" role="tab" aria-selected={mode === x.id}
            onClick={() => {
              setMode(x.id);
              setExpr(x.example);
            }}
            className={cn("rounded-full border px-3 py-1.5 text-sm transition-colors", mode === x.id ? "border-primary/50 bg-primary/10" : "border-border text-muted-foreground hover:text-foreground")}
          >
            {x.label}
          </button>
        ))}
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <div>
          <label htmlFor="explore-expr" className="text-sm font-medium">{m.task}</label>
          <input
            id="explore-expr" value={expr} onChange={(e) => setExpr(e.target.value)} spellCheck={false}
            className="mt-1.5 h-11 w-full rounded-xl border border-input bg-background/60 px-3 font-mono text-[15px] outline-none focus-visible:border-primary/60 focus-visible:ring-2 focus-visible:ring-primary/20"
          />
        </div>
        <p className="min-h-[2.75rem] text-sm text-muted-foreground sm:max-w-xs" aria-live="polite">
          {read.latex ? <>Reading <Tex>{read.latex}</Tex></> : "Can't read that yet: " + read.error}
        </p>
      </div>
      <p className="mt-4 text-sm text-muted-foreground">{m.what}</p>
      <div className="mt-4">
        {d?.scene ? (
          <div className="space-y-3">
            <TraceSceneView key={JSON.stringify(d.scene)} scene={d.scene} />
            {d.expected && (
              <p className="text-sm text-muted-foreground">
                {m.id === "slope" ? "Its derivative" : m.id === "order" ? "At x = 2 it is" : "Expanded"}: <Tex>{d.expected.latex}</Tex>
              </p>
            )}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">
            {d?.status === "unsupported" ? d.evidence[0] : d?.clarification ? d.clarification.question.replace(/\$/g, "") : "Type an expression in x above."}
          </div>
        )}
      </div>
    </main>
  );
}
