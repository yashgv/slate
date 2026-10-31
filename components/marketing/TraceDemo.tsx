"use client";

import * as React from "react";
import { TraceView } from "@/components/trace/TraceView";
import { trackEvent } from "@/lib/client";
import { applyClarification } from "@/lib/trace/clarify";
import { checkPractice, diagnose } from "@/lib/trace/engine";
import { cn } from "@/lib/utils";

const EXAMPLES = [
  { label: "(x + 2)² = x² + 4", problem: "Expand (x + 2)^2", attempt: "(x + 2)^2 = x^2 + 4" },
  { label: "d/dx sin(x²)", problem: "Differentiate sin(x^2)", attempt: "u = x^2\ndu/dx = 2x\ndy/dx = cos(x^2)" },
  { label: "Product rule", problem: "Differentiate x^2 sin(x)", attempt: "2x cos(x)" },
  { label: "(−2)²", problem: "Evaluate 3x^2 - 2x when x = -2", attempt: "-12 + 4\n= -8" },
];

/**
 * The real thing, on the landing page: the same diagnosis engine and the same
 * components as the app, running in the browser. Edit the working and the
 * diagnosis follows; nothing is sent anywhere.
 */
export function TraceDemo() {
  const [problem, setProblem] = React.useState(EXAMPLES[0].problem);
  const [attempt, setAttempt] = React.useState(EXAMPLES[0].attempt);
  const deferredProblem = React.useDeferredValue(problem);
  const deferredAttempt = React.useDeferredValue(attempt);
  const touched = React.useRef(false);
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);
  const diagnosis = React.useMemo(
    () => diagnose({ problem: deferredProblem || " ", attempt: deferredAttempt, confusing: "", note: "" }, { seed: 7 }),
    [deferredProblem, deferredAttempt],
  );
  const { practice, ...d } = diagnosis;
  const [attempts, setAttempts] = React.useState<{ answer: string; correct: boolean }[]>([]);
  React.useEffect(() => setAttempts([]), [practice?.problem]);

  const touch = () => {
    if (!touched.current) {
      touched.current = true;
      trackEvent("demo_started");
    }
  };

  return (
    <div className="overflow-hidden rounded-3xl border border-border bg-card/70 shadow-[0_40px_120px_-40px_rgba(0,0,0,0.9)] backdrop-blur">
      <div className="flex flex-wrap items-center gap-2 border-b border-border bg-background/50 px-4 py-3 sm:px-6">
        <span className="text-xs font-medium uppercase tracking-[0.14em] text-primary">Live</span>
        <span className="text-xs text-muted-foreground">Runs in your browser · edit anything</span>
        <div className="ml-auto flex flex-wrap gap-1.5" role="group" aria-label="Examples">
          {EXAMPLES.map((ex) => (
            <button
              key={ex.label} type="button"
              onClick={() => {
                touch();
                setProblem(ex.problem);
                setAttempt(ex.attempt);
              }}
              aria-pressed={problem === ex.problem && attempt === ex.attempt}
              className={cn(
                "rounded-full border px-2.5 py-1 font-mono text-[11px] transition-colors",
                problem === ex.problem ? "border-primary/50 bg-primary/10 text-foreground" : "border-border text-muted-foreground hover:text-foreground",
              )}
            >
              {ex.label}
            </button>
          ))}
        </div>
      </div>
      <div className="grid lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <div className="space-y-4 border-border p-4 sm:p-6 lg:border-r">
          <div>
            <label htmlFor="demo-problem" className="text-sm font-medium">The problem</label>
            <input
              id="demo-problem" value={problem} spellCheck={false}
              onChange={(e) => {
                touch();
                setProblem(e.target.value);
              }}
              className="mt-1.5 h-11 w-full rounded-xl border border-input bg-background/60 px-3 font-mono text-[15px] outline-none focus-visible:border-primary/60 focus-visible:ring-2 focus-visible:ring-primary/20"
            />
          </div>
          <div>
            <label htmlFor="demo-attempt" className="text-sm font-medium">The working <span className="font-normal text-muted-foreground">(one step per line)</span></label>
            <textarea
              id="demo-attempt" value={attempt} rows={4} spellCheck={false}
              onChange={(e) => {
                touch();
                setAttempt(e.target.value);
              }}
              className="mt-1.5 block w-full resize-y rounded-xl border border-input bg-background/60 px-3 py-2.5 font-mono text-[15px] leading-7 outline-none focus-visible:border-primary/60 focus-visible:ring-2 focus-visible:ring-primary/20"
            />
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Try fixing the working: write <code className="font-mono text-foreground/80">x^2 + 4x + 4</code> and watch the verdict change. Or break it a new way.
          </p>
          {/* Timing is measured in this browser, so it is shown only once mounted (the server's figure would differ). */}
          <p className="figure text-[11px] text-muted-foreground" aria-live="polite">
            {mounted ? "checked in " + (diagnosis.ms ?? 0) + " ms · " : ""}{diagnosis.checks.verified} step{diagnosis.checks.verified === 1 ? "" : "s"} verified{diagnosis.checks.unverified ? " · " + diagnosis.checks.unverified + " not checked" : ""}
          </p>
        </div>
        <div className="max-h-[46rem] overflow-y-auto p-4 scroll-thin sm:p-6">
          <TraceView
            diagnosis={d}
            mode="demo"
            practice={practice ? [{ index: 0, prompt: practice.prompt, latex: practice.latex, hints: practice.hints, attempts, solved: attempts.some((a) => a.correct), answerLatex: attempts.some((a) => a.correct) ? practice.answerLatex : null }] : []}
            onCheck={async (_i, answer) => {
              const result = checkPractice(practice!, answer);
              setAttempts((a) => [...a, { answer, correct: result.correct }]);
              trackEvent("demo_checked", { status: result.correct ? "correct" : "incorrect" });
              return { result, answerLatex: result.correct ? practice!.answerLatex : null };
            }}
            onClarify={(text) => {
              const option = d.clarification?.options.find((o) => o.text === text);
              if (!option) return;
              const next = applyClarification({ problem, attempt }, option);
              setProblem(next.problem);
              setAttempt(next.attempt);
            }}
          />
        </div>
      </div>
    </div>
  );
}
