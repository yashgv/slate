"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, ChevronDown, Loader2 } from "lucide-react";
import { Tex } from "@/components/math/Tex";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client";
import { toLatex } from "@/lib/math/symbolic";
import { Ambiguous, readExpression, splitWorking } from "@/lib/trace/input";
import { cn } from "@/lib/utils";

/** Three real mistakes, one per kind of check. */
export const EXAMPLES = [
  { label: "(x + 2)² = x² + 4", problem: "Expand (x + 2)^2", attempt: "(x + 2)^2 = x^2 + 4" },
  { label: "d/dx sin(x²) = cos(x²)", problem: "Differentiate sin(x^2)", attempt: "dy/dx = cos(x^2)" },
  { label: "3x² − 2x at x = −2", problem: "Evaluate 3x^2 - 2x when x = -2", attempt: "-12 + 4\n= -8" },
];

/**
 * "Check my working": a problem, the learner's working line by line, and
 * optionally what confuses them. Each line shows how it was read as it is
 * typed, so notation problems surface before the check, not after.
 */
export function TraceForm({ initial, autoFocus }: { initial?: { problem: string; attempt: string }; autoFocus?: boolean }) {
  const router = useRouter();
  const [problem, setProblem] = React.useState(initial?.problem ?? "");
  const [attempt, setAttempt] = React.useState(initial?.attempt ?? "");
  const [confusing, setConfusing] = React.useState("");
  const [note, setNote] = React.useState("");
  const [more, setMore] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const lines = React.useMemo(() => splitWorking(attempt).map((s) => {
    try {
      return { raw: s.text, latex: toLatex(readExpression(s.text)), note: null as string | null };
    } catch (e) {
      return { raw: s.text, latex: null, note: e instanceof Ambiguous ? "two readings: you'll be asked which" : "can't read this yet" };
    }
  }), [attempt]);

  async function submit() {
    if (!problem.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const t = await api<{ id: string }>("/api/traces", { method: "POST", json: { problem, attempt, confusing, note } });
      router.push("/trace/" + t.id);
    } catch (e: any) {
      setError(e.message);
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      onKeyDown={(e) => {
        if ((e.metaKey || e.ctrlKey) && e.key === "Enter") void submit();
      }}
      className="space-y-4"
    >
      <div>
        <label htmlFor="trace-problem" className="text-sm font-medium">The problem</label>
        <textarea
          id="trace-problem" value={problem} onChange={(e) => setProblem(e.target.value)} rows={1} maxLength={2000} autoFocus={autoFocus}
          placeholder="e.g. Expand (x + 2)^2   ·   Differentiate sin(x^2)   ·   Evaluate 3x^2 - 2x when x = -2"
          className="mt-1.5 block w-full resize-none rounded-xl border border-input bg-background/60 px-4 py-3 text-[15px] outline-none placeholder:text-muted-foreground/55 focus-visible:border-primary/60 focus-visible:ring-2 focus-visible:ring-primary/20"
        />
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)]">
        <div>
          <label htmlFor="trace-attempt" className="text-sm font-medium">Your working <span className="font-normal text-muted-foreground">(one step per line; optional)</span></label>
          <textarea
            id="trace-attempt" value={attempt} onChange={(e) => setAttempt(e.target.value)} rows={5} maxLength={4000} spellCheck={false}
            placeholder={"(x + 2)^2 = x^2 + 4"}
            className="mt-1.5 block w-full resize-y rounded-xl border border-input bg-background/60 px-4 py-3 font-mono text-[14.5px] leading-7 outline-none placeholder:text-muted-foreground/45 focus-visible:border-primary/60 focus-visible:ring-2 focus-visible:ring-primary/20"
          />
        </div>
        <div aria-live="polite">
          <p className="text-sm font-medium">How Slate reads it</p>
          <div className="mt-1.5 min-h-[8.25rem] rounded-xl border border-dashed border-border px-4 py-3">
            {lines.length === 0 ? (
              <p className="text-sm text-muted-foreground">Your steps appear here as maths as you type. No working? Slate will show the method and give you one to try.</p>
            ) : (
              <ol className="space-y-1.5">
                {lines.map((l, i) => (
                  <li key={i} className="flex items-baseline gap-2 text-[15px]">
                    <span className="figure w-4 shrink-0 text-xs text-muted-foreground">{i + 1}</span>
                    {l.latex ? <Tex className="min-w-0 overflow-x-auto">{l.latex}</Tex> : <span className="text-sm text-warning">{l.raw}: {l.note}</span>}
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      </div>

      <div>
        <button type="button" onClick={() => setMore(!more)} aria-expanded={more} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          Tell Slate where you're stuck <span className="text-xs">(optional)</span> <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", more && "rotate-180")} />
        </button>
        {more && (
          <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="trace-confusing" className="text-xs text-muted-foreground">Which step confuses you?</label>
              <input id="trace-confusing" value={confusing} onChange={(e) => setConfusing(e.target.value)} maxLength={500} className="mt-1 h-10 w-full rounded-lg border border-input bg-background/60 px-3 text-sm outline-none focus-visible:border-primary/60" />
            </div>
            <div>
              <label htmlFor="trace-note" className="text-xs text-muted-foreground">What were you trying to do?</label>
              <input id="trace-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} className="mt-1 h-10 w-full rounded-lg border border-input bg-background/60 px-3 text-sm outline-none focus-visible:border-primary/60" />
            </div>
          </div>
        )}
      </div>

      {error && <p className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">{error}</p>}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant="brand" size="lg" disabled={!problem.trim() || busy}>
          {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> Checking…</> : <>Find where it breaks <ArrowRight className="h-4 w-4" /></>}
        </Button>
        <span className="hidden text-xs text-muted-foreground sm:inline"><kbd className="font-mono">Ctrl</kbd>+<kbd className="font-mono">Enter</kbd></span>
        <div className="flex flex-wrap gap-1.5 sm:ml-auto">
          <span className="self-center text-xs text-muted-foreground">Try:</span>
          {EXAMPLES.map((ex) => (
            <button
              key={ex.label} type="button"
              onClick={() => {
                setProblem(ex.problem);
                setAttempt(ex.attempt);
              }}
              className="rounded-full border border-border px-2.5 py-1 font-mono text-xs text-foreground/80 transition-colors hover:border-primary/40 hover:text-foreground"
            >
              {ex.label}
            </button>
          ))}
        </div>
      </div>
    </form>
  );
}
