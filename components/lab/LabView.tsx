"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, Clapperboard, Eye, Loader2, X } from "lucide-react";
import { AddToCollection } from "@/components/library/AddToCollection";
import { InteractiveCanvas } from "@/components/studio/InteractiveCanvas";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client";
import { DOMAINS } from "@/lib/domains";
import { labById } from "@/lib/labs";
import type { Prediction } from "@/lib/predict";
import { cn } from "@/lib/utils";
import type { SimState } from "./SimCanvas";

const STAGE = { background: "#0f141a", colors: ["#41C9D9", "#F5B44A", "#F2808A", "#3DD5B5"] };

type Question = Omit<Prediction, "answer" | "explanation">;
type Verdict = { correct: boolean; answer: number; explanation: string };

/**
 * One experiment. Left: the question and the idea. Centre: the live canvas.
 * Right: what changed and why, a prediction to commit to before seeing the
 * answer, and the way out to a rendered lesson. On phones it stacks in that
 * order: question, canvas, explanation.
 */
export function LabView({ id }: { id: string }) {
  const lab = labById(id)!;
  const router = useRouter();
  const [state, setState] = React.useState<SimState | null>(null);
  const [history, setHistory] = React.useState<string[]>([]);
  const [making, setMaking] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // Keep the last few distinct readings: "what changed" is the difference between them.
  const onState = React.useCallback((s: SimState) => {
    setState(s);
    setHistory((h) => (h[0] === s.text ? h : [s.text, ...h].slice(0, 4)));
  }, []);

  async function makeLesson() {
    setMaking(true);
    setError(null);
    try {
      const { id: lessonId } = await api<{ id: string }>("/api/labs/" + lab.id + "/lesson", { method: "POST", json: {} });
      router.push("/lesson/" + lessonId);
    } catch (e: any) {
      setError(e.message);
      setMaking(false);
    }
  }

  return (
    <main id="main" className="mx-auto w-full max-w-7xl px-4 pb-20 pt-6 sm:px-8 lg:pt-8">
      <Link href="/app/lab" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-3.5 w-3.5" /> Lab
      </Link>
      <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-[16rem_minmax(0,1fr)_22rem]">
        <aside className="space-y-4">
          <div>
            <p className="t-meta">{DOMAINS[lab.domain].name}</p>
            <h1 className="t-h1 mt-1.5">{lab.title}</h1>
            <p className="mt-3 text-[15px] leading-relaxed">{lab.question}</p>
          </div>
          {lab.spec.prompt && <p className="rounded-lg bg-accent px-3 py-2 text-sm text-accent-foreground">Try this: {lab.spec.prompt}</p>}
          {lab.related.length > 0 && (
            <div>
              <h2 className="t-meta">Connected ideas</h2>
              <ul className="mt-2 space-y-2">
                {lab.related.map((r) => {
                  const other = labById(r.id);
                  return other ? (
                    <li key={r.id}>
                      <Link href={"/app/lab/" + r.id} className="group block rounded-lg p-2 -mx-2 hover:bg-card">
                        <span className="flex items-center gap-1 text-sm font-medium">
                          {other.title} <ArrowRight className="h-3 w-3 text-primary transition-transform group-hover:translate-x-0.5" />
                        </span>
                        <span className="text-xs text-muted-foreground">{r.why}</span>
                      </Link>
                    </li>
                  ) : null;
                })}
              </ul>
            </div>
          )}
        </aside>

        <section aria-label="Experiment" className="min-w-0">
          <InteractiveCanvas spec={lab.spec} colors={STAGE.colors} background={STAGE.background} onState={onState} />
        </section>

        <aside className="space-y-4">
          <div className="rounded-xl bg-card p-4 elev-1" aria-live="polite">
            <h2 className="t-h3">What you are seeing</h2>
            <p className="mt-1.5 text-sm leading-relaxed">{state?.text ?? "…"}</p>
            {history.length > 1 && (
              <p className="mt-2 border-t pt-2 text-xs leading-relaxed text-muted-foreground">
                <span className="font-medium text-foreground">Before your last change:</span> {history[1]}
              </p>
            )}
            <h3 className="t-h3 mt-4">Why</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{state?.why ?? lab.insight}</p>
          </div>

          <Predict labId={lab.id} />

          <div className="rounded-xl bg-card p-4 elev-1">
            <h2 className="t-h3">Make it a lesson</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
              A Manim video of this exact experiment, storyboarded from the lab with no AI call. Edit it in Motion Studio, then render.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="brand" size="sm" onClick={() => void makeLesson()} disabled={making}>
                {making ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Clapperboard className="h-3.5 w-3.5" />} Create lesson
              </Button>
              <AddToCollection item={{ type: "lab", id: lab.id }} />
            </div>
            {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
          </div>

          <details className="rounded-xl bg-card p-4 elev-1">
            <summary className="cursor-pointer text-sm font-medium">The idea, in full</summary>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{lab.insight}</p>
          </details>
        </aside>
      </div>
    </main>
  );
}

/** Predict before revealing: commit to an answer, then see the computed one and why. */
function Predict({ labId }: { labId: string }) {
  const [q, setQ] = React.useState<Question | null>(null);
  const [none, setNone] = React.useState(false);
  const [choice, setChoice] = React.useState<number | null>(null);
  const [verdict, setVerdict] = React.useState<Verdict | null>(null);
  const [tries, setTries] = React.useState(0);

  const load = React.useCallback(() => {
    setChoice(null);
    setVerdict(null);
    setTries(0);
    api<{ question: Question }>("/api/labs/" + labId + "/predict?seed=" + Math.floor(Math.random() * 1e9))
      .then((r) => setQ(r.question))
      .catch(() => setNone(true));
  }, [labId]);
  React.useEffect(load, [load]);

  if (none) return null;
  if (!q) return <div className="shimmer h-40 rounded-xl bg-card elev-1" aria-busy="true" />;

  async function submit(i: number) {
    setChoice(i);
    const v = await api<Verdict>("/api/labs/" + labId + "/predict", { method: "POST", json: { seed: q!.seed, choice: i, firstTry: tries === 0 } });
    setTries((t) => t + 1);
    setVerdict(v);
  }

  return (
    <div className="rounded-xl border border-primary/30 bg-card p-4 elev-1">
      <h2 className="flex items-center gap-2 t-h3">
        <Eye className="h-4 w-4 text-primary" /> Predict first
      </h2>
      <p className="mt-1.5 text-sm leading-relaxed">{q.prompt}</p>
      <div className="mt-3 space-y-1.5" role="radiogroup" aria-label="Your prediction">
        {q.choices.map((c, i) => {
          const picked = choice === i;
          const right = verdict && verdict.answer === i;
          return (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={picked}
              disabled={Boolean(verdict)}
              onClick={() => void submit(i)}
              className={cn(
                "flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm transition-colors",
                verdict && right ? "border-success bg-success/10" : verdict && picked ? "border-destructive/60 bg-destructive/5" : "hover:bg-secondary",
              )}
            >
              {verdict && right ? <Check className="h-3.5 w-3.5 shrink-0 text-success" /> : verdict && picked ? <X className="h-3.5 w-3.5 shrink-0 text-destructive" /> : <span className="h-3.5 w-3.5 shrink-0 rounded-full border" />}
              {c}
            </button>
          );
        })}
      </div>
      {verdict && (
        <div className="mt-3 text-sm leading-relaxed" role="status">
          <p className={cn("font-medium", verdict.correct ? "text-success" : "text-destructive")}>
            {verdict.correct ? (tries === 1 ? "Right, first time." : "Right.") : "Not quite. The run says otherwise:"}
          </p>
          <p className="mt-1 text-muted-foreground">{verdict.explanation}</p>
          <button type="button" onClick={load} className="mt-2 text-sm font-medium text-primary underline decoration-brand decoration-2 underline-offset-4 hover:decoration-current">
            Another question
          </button>
        </div>
      )}
      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">Answers are computed from the experiment itself. A first try counts towards your progress.</p>
    </div>
  );
}
