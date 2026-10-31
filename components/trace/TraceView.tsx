"use client";

import * as React from "react";
import { AlertTriangle, ArrowRight, Check, CircleDashed, HelpCircle, Lightbulb, Loader2, RotateCcw, ShieldCheck, X } from "lucide-react";
import { MathText, Tex } from "@/components/math/Tex";
import { TraceSceneView } from "@/components/trace/scenes";
import { Button } from "@/components/ui/button";
import type { PracticeResult } from "@/lib/trace/engine";
import { readExpression } from "@/lib/trace/input";
import { toLatex } from "@/lib/math/symbolic";
import { DEPTHS, type Depth, type Diagnosis, type Evidence, type TraceStep } from "@/lib/trace/schema";
import { cn } from "@/lib/utils";

type D = Omit<Diagnosis, "practice">;

const STATUS: Record<D["status"], { title: string; tone: string; icon: React.ComponentType<{ className?: string }> }> = {
  error: { title: "Here's where it breaks", tone: "border-rose/40 bg-rose/[0.07] text-rose", icon: X },
  correct: { title: "Every step checks out", tone: "border-success/40 bg-success/[0.07] text-success", icon: Check },
  incomplete: { title: "Right so far, not finished", tone: "border-warning/40 bg-warning/[0.07] text-warning", icon: CircleDashed },
  "no-attempt": { title: "How it works", tone: "border-primary/40 bg-primary/[0.07] text-primary", icon: Lightbulb },
  "needs-clarification": { title: "One question first", tone: "border-warning/40 bg-warning/[0.07] text-warning", icon: HelpCircle },
  unsupported: { title: "Trace can't check this yet", tone: "border-border bg-foreground/[0.03] text-muted-foreground", icon: AlertTriangle },
};

const VERDICT: Record<TraceStep["verdict"], { label: string; cls: string; icon: React.ComponentType<{ className?: string }> }> = {
  given: { label: "given", cls: "text-muted-foreground border-border", icon: CircleDashed },
  correct: { label: "checks out", cls: "text-success border-success/30 bg-success/[0.06]", icon: Check },
  incorrect: { label: "breaks here", cls: "text-rose border-rose/40 bg-rose/[0.08]", icon: X },
  unverified: { label: "not checked", cls: "text-warning border-warning/30", icon: HelpCircle },
  unreadable: { label: "couldn't read", cls: "text-warning border-warning/30", icon: HelpCircle },
  "after-error": { label: "after the break", cls: "text-muted-foreground border-border", icon: CircleDashed },
};

const DEPTH_LABEL: Record<Depth, string> = { intuitive: "Intuitive", steps: "Step by step", visual: "Visual", formal: "Formal" };

export type PracticeItem = {
  index: number;
  prompt: string;
  latex: string;
  hints: string[];
  attempts: { answer: string; correct: boolean }[];
  solved: boolean;
  answerLatex: string | null;
};

export type TraceViewProps = {
  diagnosis: D;
  /** The learner's working, shown above the timeline when it is theirs to see. */
  mode: "owner" | "shared" | "demo";
  practice: PracticeItem[];
  onCheck: (index: number, answer: string, hints: number) => Promise<{ result: PracticeResult; answerLatex?: string | null }>;
  onAnother?: () => Promise<void>;
  onReveal?: (index: number) => Promise<void>;
  onClarify?: (text: string) => void;
  onDepth?: (depth: Depth) => void;
  /** Extra actions under the explanation (lesson, share). */
  actions?: React.ReactNode;
};

export function TraceView({ diagnosis: d, mode, practice, onCheck, onAnother, onReveal, onClarify, onDepth, actions }: TraceViewProps) {
  const s = STATUS[d.status];
  const errorStep = d.firstError !== null ? d.steps[d.firstError] : null;
  const [depth, setDepth] = React.useState<Depth>(d.misconception ? "intuitive" : "steps");

  return (
    <article className="space-y-6">
      {/* Problem and verdict */}
      <header className="space-y-4">
        <div className="overflow-x-auto scroll-thin">
          <Tex display className="text-[1.35rem]">{d.headline}</Tex>
        </div>
        <div className={cn("flex items-start gap-3 rounded-xl border px-4 py-3", s.tone)} role="status">
          <s.icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div className="min-w-0 text-foreground">
            <p className="font-medium">{s.title}{errorStep ? ": step " + (d.firstError! + 1) : ""}</p>
            {d.misconception && <p className="mt-1 text-sm text-foreground/85"><MathText>{d.misconception.summary}</MathText></p>}
            {!d.misconception && d.evidence[0] && <p className="mt-1 text-sm text-foreground/85"><MathText>{d.evidence[0]}</MathText></p>}
            {d.next.text && d.status !== "error" && <p className="mt-1 text-sm text-muted-foreground"><MathText>{d.next.text}</MathText></p>}
          </div>
        </div>
      </header>

      {d.clarification && (
        <section aria-labelledby="clarify" className="rounded-xl border border-warning/30 p-4">
          <h2 id="clarify" className="text-sm font-medium"><MathText>{d.clarification.question}</MathText></h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {d.clarification.options.map((o) => (
              <Button key={o.text} variant="outline" size="sm" onClick={() => onClarify?.(o.text)} disabled={!onClarify}>
                {/^[A-Z][a-z]+$/.test(o.label) ? o.label : <Tex>{o.label}</Tex>}
              </Button>
            ))}
          </div>
        </section>
      )}

      {/* The working, step by step */}
      {d.steps.length > 0 && (
        <section aria-labelledby="timeline">
          <h2 id="timeline" className="mb-2 text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">{mode === "shared" ? "The working" : "Your working, step by step"}</h2>
          <ol className="space-y-1.5">
            {d.steps.map((st, i) => {
              const v = VERDICT[st.verdict];
              const isError = i === d.firstError;
              return (
                <li key={i} className={cn("rounded-xl border px-3 py-2.5 transition-colors", isError ? "border-rose/50 bg-rose/[0.05] ring-1 ring-rose/30" : "border-border bg-card/40")}>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="figure w-5 shrink-0 text-xs text-muted-foreground" aria-label={"Step " + (i + 1)}>{i + 1}</span>
                    {st.label && <span className="text-xs text-muted-foreground">{st.label} =</span>}
                    <div className="min-w-0 flex-1 overflow-x-auto scroll-thin">
                      {st.latex ? <Tex className="text-[15px]">{st.latex}</Tex> : <code className="text-sm">{st.raw}</code>}
                    </div>
                    <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium", v.cls)}>
                      <v.icon className="h-3 w-3" aria-hidden="true" /> {v.label}
                    </span>
                  </div>
                  {(isError || st.verdict === "unreadable" || st.verdict === "unverified") && st.detail && (
                    <p className="mt-1.5 pl-8 text-[13px] text-muted-foreground"><MathText>{st.detail}</MathText></p>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {/* Yours against the correct line */}
      {errorStep && d.expected && (
        <section aria-label="Your step and the correct one" className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-rose/30 bg-rose/[0.04] p-4">
            <p className="text-xs font-medium uppercase tracking-[0.12em] text-rose">You wrote</p>
            <div className="mt-2 overflow-x-auto scroll-thin"><Tex display>{errorStep.latex ?? "\\text{" + errorStep.raw + "}"}</Tex></div>
          </div>
          <div className="rounded-xl border border-success/30 bg-success/[0.04] p-4">
            <p className="text-xs font-medium uppercase tracking-[0.12em] text-success">{d.task?.kind === "differentiate" ? "The derivative is" : d.task?.kind === "evaluate" ? "The value is" : "It should be"}</p>
            <div className="mt-2 overflow-x-auto scroll-thin"><Tex display>{d.expected.latex}</Tex></div>
          </div>
        </section>
      )}

      {d.evidence.length > (d.misconception ? 0 : 1) && (
        <ul className="space-y-1.5 text-sm" aria-label="Evidence">
          {d.evidence.slice(d.misconception ? 0 : 1).map((e, i) => (
            <li key={i} className="flex gap-2 text-foreground/85"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" /> <MathText>{e}</MathText></li>
          ))}
        </ul>
      )}

      {/* Explore and explain */}
      {d.scene && (
        <section aria-labelledby="explore-h">
          <h2 id="explore-h" className="mb-2 text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">Explore it</h2>
          <TraceSceneView scene={d.scene} />
          {d.explanations.visual && <p className="mt-2 text-sm text-muted-foreground"><MathText>{d.explanations.visual}</MathText></p>}
        </section>
      )}

      {(d.explanations.intuitive.length > 0 || d.worked.length > 0) && (
        <section aria-labelledby="why-h">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="why-h" className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">Why</h2>
            <div role="tablist" aria-label="How to explain it" className="flex rounded-lg border bg-background/50 p-0.5">
              {DEPTHS.filter((k) => k !== "visual" || !d.scene).map((k) => (
                <button
                  key={k} role="tab" type="button" aria-selected={depth === k}
                  onClick={() => {
                    setDepth(k);
                    onDepth?.(k);
                  }}
                  className={cn("rounded-md px-2.5 py-1 text-xs font-medium transition-colors", depth === k ? "bg-secondary text-foreground ring-1 ring-primary/30" : "text-muted-foreground hover:text-foreground")}
                >
                  {DEPTH_LABEL[k]}
                </button>
              ))}
            </div>
          </div>
          <div role="tabpanel" className="mt-3 rounded-xl border border-border bg-card/40 p-4 text-[15px] leading-relaxed">
            {depth === "steps" ? (
              <ol className="space-y-2">
                {d.explanations.steps.map((l, i) => (
                  <li key={i} className="grid gap-x-4 sm:grid-cols-[minmax(0,1fr)_14rem]">
                    <div className="overflow-x-auto scroll-thin"><Tex>{l.latex}</Tex></div>
                    {l.why && <p className="text-sm text-muted-foreground">{l.why}</p>}
                  </li>
                ))}
              </ol>
            ) : depth === "visual" ? (
              <p><MathText>{d.explanations.visual}</MathText></p>
            ) : (
              <div className="space-y-2">
                {(depth === "intuitive" ? d.explanations.intuitive : d.explanations.formal).map((p, i) => <p key={i}><MathText>{p}</MathText></p>)}
              </div>
            )}
          </div>
          {actions && <div className="mt-3 flex flex-wrap gap-2">{actions}</div>}
        </section>
      )}

      {d.ledger.length > 0 && <Ledger ledger={d.ledger} interpreted={d.interpreted} />}

      {practice.length > 0 && (
        <section aria-labelledby="practice-h" className="space-y-3">
          <h2 id="practice-h" className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">Now try one on your own</h2>
          {practice.map((p) => (
            <PracticeCard key={p.index} item={p} onCheck={onCheck} onReveal={onReveal} />
          ))}
          {onAnother && practice.every((p) => p.solved || p.answerLatex) && (
            <Button variant="outline" onClick={() => void onAnother()}>Another one <ArrowRight className="h-4 w-4" /></Button>
          )}
        </section>
      )}
    </article>
  );
}

/** How each step was checked: method, strength, status. Collapsed by default. */
function Ledger({ ledger, interpreted }: { ledger: Evidence[]; interpreted: boolean }) {
  const STRENGTH: Record<Evidence["strength"], string> = {
    exact: "proved exactly", sampled: "agrees at sample points", counterexample: "counterexample found", none: "not checked",
  };
  const METHOD: Record<Evidence["method"], string> = {
    "polynomial-identity": "polynomial identity (term by term)", "exact-arithmetic": "arithmetic", "numeric-sampling": "numeric sampling",
    "symbolic-derivative": "symbolic derivative, then sampling", none: "none",
  };
  return (
    <details className="group rounded-xl border border-border bg-card/30 [&_summary::-webkit-details-marker]:hidden">
      <summary className="flex cursor-pointer items-center gap-2 px-4 py-3 text-sm text-muted-foreground hover:text-foreground">
        <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" /> How this was checked
        <span className="ml-auto text-xs group-open:hidden">show</span>
      </summary>
      <div className="space-y-2 px-4 pb-4 text-[13px]">
        {interpreted && (
          <p className="rounded-lg border border-warning/30 bg-warning/[0.06] px-3 py-2 text-foreground/85">
            Your working was read by a language model before being checked. Make sure each step above says what you meant.
          </p>
        )}
        <ul className="divide-y divide-white/[0.05]">
          {ledger.map((e, i) => (
            <li key={i} className="grid gap-1 py-2 sm:grid-cols-[3rem_minmax(0,1fr)_12rem]">
              <span className="figure text-muted-foreground">{e.step < 0 ? "read" : "step " + (e.step + 1)}</span>
              <span className="text-foreground/85">{e.claim}{e.assumptions.length ? <span className="block text-xs text-muted-foreground">{e.assumptions.join("; ")}</span> : null}</span>
              <span className={cn("text-xs", e.status === "verified" ? "text-success" : e.status === "failed" ? "text-rose" : "text-warning")}>
                {e.status.replace("_", " ")} · {STRENGTH[e.strength]}{e.points ? " (" + e.points + ")" : ""}
                <span className="block text-muted-foreground">{METHOD[e.method]}</span>
              </span>
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">
          “Proved exactly” means the two sides were compared symbolically. “Agrees at sample points” is strong evidence, not a proof. A counterexample shows a step is wrong.
        </p>
      </div>
    </details>
  );
}

function PracticeCard({ item, onCheck, onReveal }: { item: PracticeItem; onCheck: TraceViewProps["onCheck"]; onReveal?: TraceViewProps["onReveal"] }) {
  const [answer, setAnswer] = React.useState("");
  const [hints, setHints] = React.useState(0);
  const [busy, setBusy] = React.useState(false);
  const [result, setResult] = React.useState<{ result: PracticeResult; answerLatex?: string | null } | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const preview = React.useMemo(() => {
    if (!answer.trim()) return null;
    try {
      return { ok: true as const, latex: toLatex(readExpression(answer)) };
    } catch (e) {
      return { ok: false as const, text: (e as Error).message };
    }
  }, [answer]);
  const solved = item.solved || result?.result.correct;

  async function submit() {
    if (!answer.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      setResult(await onCheck(item.index, answer, hints));
    } catch (e: any) {
      setError(e?.message ?? "Couldn't check that.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={cn("rounded-2xl border p-4 sm:p-5", solved ? "border-success/40 bg-success/[0.04]" : "border-border bg-card/50")}>
      <p className="text-sm text-muted-foreground">{item.prompt}</p>
      <div className="mt-1 overflow-x-auto scroll-thin"><Tex display className="text-lg">{item.latex}</Tex></div>
      {!solved && (
        <form
          className="mt-3 space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <label htmlFor={"answer-" + item.index} className="sr-only">Your answer</label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id={"answer-" + item.index} value={answer} onChange={(e) => setAnswer(e.target.value)} autoComplete="off" spellCheck={false}
              placeholder="Your answer"
              className="h-11 min-w-0 flex-1 rounded-lg border border-input bg-background/60 px-3 font-mono text-[15px] outline-none focus-visible:border-primary/60 focus-visible:ring-2 focus-visible:ring-primary/20"
            />
            <Button type="submit" variant="brand" className="h-11" disabled={!answer.trim() || busy}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Check
            </Button>
          </div>
          <p className="min-h-[1.25rem] text-xs text-muted-foreground" aria-live="polite">
            {preview?.ok ? <>Read as <Tex>{preview.latex}</Tex></> : preview ? "Can't read that yet: " + preview.text : "Type with ^ for powers; brackets for function arguments."}
          </p>
        </form>
      )}
      {error && <p className="mt-2 text-sm text-destructive" role="alert">{error}</p>}
      {result && (
        <div className={cn("mt-3 rounded-lg border px-3 py-2 text-sm", result.result.correct ? "border-success/40 text-success" : "border-rose/40")} role="status">
          <p className={result.result.correct ? "" : "text-foreground/90"}>
            {result.result.correct ? <Check className="mr-1 inline h-4 w-4" /> : null}
            {result.result.misconception && <span className="font-medium text-rose">{result.result.misconception.title}. </span>}
            <MathText>{result.result.feedback}</MathText>
          </p>
        </div>
      )}
      {!solved && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {hints < item.hints.length && (
            <Button variant="ghost" size="sm" onClick={() => setHints((h) => h + 1)}>
              <Lightbulb className="h-3.5 w-3.5" /> {hints ? "Another hint" : "Hint"}
            </Button>
          )}
          {onReveal && (item.attempts.length > 0 || result) && !item.answerLatex && (
            <Button variant="ghost" size="sm" onClick={() => void onReveal(item.index)}><RotateCcw className="h-3.5 w-3.5" /> Show the answer</Button>
          )}
        </div>
      )}
      {hints > 0 && !solved && (
        <ol className="mt-2 space-y-1 text-sm text-foreground/85">
          {item.hints.slice(0, hints).map((h, i) => <li key={i} className="flex gap-2"><Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" /> <MathText>{h}</MathText></li>)}
        </ol>
      )}
      {(item.answerLatex || result?.answerLatex) && (
        <p className="mt-3 text-sm text-muted-foreground">Answer: <Tex>{(item.answerLatex ?? result?.answerLatex)!}</Tex></p>
      )}
    </div>
  );
}
