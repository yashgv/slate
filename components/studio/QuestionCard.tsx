"use client";

import * as React from "react";
import { HelpCircle, Loader2, PlayCircle, RefreshCw } from "lucide-react";
import { MathText } from "@/components/math/Tex";
import type { QuizAttempt, QuizQuestion } from "@/lib/lesson";
import { cn } from "@/lib/utils";
import { CheckIcon } from "./CheckBadge";

const KIND: Record<QuizQuestion["kind"], string> = {
  conceptual: "Concept",
  application: "Apply it",
  misconception: "Common trap",
  practice: "Practice",
};

export function QuestionCard({
  q,
  number,
  attempts,
  sceneLabel,
  canAct,
  onAnswer,
  onRewatch,
  onExplain,
  onPractice,
}: {
  q: QuizQuestion;
  number?: number;
  attempts: QuizAttempt[];
  sceneLabel?: string;
  canAct: boolean;
  onAnswer: (choice: number) => Promise<void>;
  onRewatch?: () => void;
  onExplain?: (context: string) => void;
  onPractice?: (choice: number) => Promise<void>;
}) {
  const mine = attempts.filter((a) => a.questionId === q.id);
  const last = mine[mine.length - 1];
  const [picked, setPicked] = React.useState<number | null>(last?.choice ?? null);
  const [busy, setBusy] = React.useState<"answer" | "practice" | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const answered = picked != null;
  const right = answered && q.choices[picked!]?.correct;
  const chosen = answered ? q.choices[picked!] : null;

  const answer = async (i: number) => {
    if (answered || busy || !canAct) return;
    setPicked(i);
    setBusy("answer");
    setError(null);
    try {
      await onAnswer(i);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <article className="rounded-xl border bg-card/60 p-4" aria-labelledby={"q-" + q.id}>
      <div className="mb-2 flex items-center gap-2 text-[11px] text-muted-foreground">
        {number != null && <span className="figure">Q{number}</span>}
        <span className="rounded-full border px-1.5 py-px">{KIND[q.kind]}</span>
        {sceneLabel && <span className="truncate">· {sceneLabel}</span>}
        {mine.length > 1 && <span className="ml-auto">{mine.length} tries</span>}
      </div>
      <p id={"q-" + q.id} className="text-[15px] leading-relaxed">
        <MathText>{q.prompt}</MathText>
      </p>

      <div role="radiogroup" aria-label="Answers" className="mt-3 space-y-1.5">
        {q.choices.map((c, i) => {
          const isPicked = picked === i;
          const reveal = answered;
          return (
            <button
              key={i}
              type="button"
              role="radio"
              aria-checked={isPicked}
              disabled={answered || !canAct}
              onClick={() => void answer(i)}
              className={cn(
                "flex w-full items-start gap-2.5 rounded-lg border px-3 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                !reveal && "hover:border-foreground/25 hover:bg-secondary/40",
                reveal && c.correct && "border-success/50 bg-success/10",
                reveal && isPicked && !c.correct && "border-destructive/50 bg-destructive/10",
                reveal && !isPicked && !c.correct && "opacity-60",
              )}
            >
              <span
                className={cn(
                  "figure mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border text-[10px]",
                  isPicked && "border-foreground/50",
                )}
                aria-hidden="true"
              >
                {String.fromCharCode(65 + i)}
              </span>
              <span className="min-w-0 flex-1">
                <MathText>{c.text}</MathText>
              </span>
              {busy === "answer" && isPicked && <Loader2 className="mt-0.5 h-4 w-4 animate-spin" />}
            </button>
          );
        })}
      </div>

      {error && <p className="mt-2 text-xs text-destructive">{error}</p>}

      {answered && chosen && (
        <div className="mt-3 space-y-2 text-sm leading-relaxed" aria-live="polite">
          <p className={cn("font-medium", right ? "text-success" : "text-destructive")}>{right ? "Right." : "Not quite."}</p>
          {chosen.feedback && (
            <p>
              <MathText>{chosen.feedback}</MathText>
            </p>
          )}
          {!right && chosen.misconception && (
            <p className="text-xs">
              <span className="text-muted-foreground">The trap: </span>
              <span className="text-warning">{chosen.misconception}</span>
            </p>
          )}
          {q.explanation && (
            <p className="text-muted-foreground">
              <MathText>{q.explanation}</MathText>
            </p>
          )}
          {q.check && (
            <p className="flex items-start gap-1.5 text-[11px] text-muted-foreground">
              <CheckIcon status={q.check.status} className="mt-px" />
              <span>
                {q.check.status === "passed" ? "The answer's equation was checked: " + q.check.detail : "The answer's equation could not be checked automatically."}
              </span>
            </p>
          )}

          {!right && canAct && (
            <div className="flex flex-wrap gap-2 pt-1">
              {onRewatch && (
                <button type="button" onClick={onRewatch} className="flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs hover:bg-secondary">
                  <PlayCircle className="h-3.5 w-3.5" /> Rewatch {sceneLabel ? sceneLabel.split(" · ")[0].toLowerCase() : "the scene"}
                </button>
              )}
              {onExplain && (
                <button
                  type="button"
                  onClick={() => onExplain("I answered \"" + chosen.text + "\" to: " + q.prompt + (chosen.misconception ? " (" + chosen.misconception + ")" : ""))}
                  className="flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs hover:bg-secondary"
                >
                  <HelpCircle className="h-3.5 w-3.5" /> Explain it differently
                </button>
              )}
              {onPractice && (
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={async () => {
                    setBusy("practice");
                    setError(null);
                    try {
                      await onPractice(picked!);
                    } catch (e: any) {
                      setError(e.message);
                    } finally {
                      setBusy(null);
                    }
                  }}
                  className="flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs hover:bg-secondary disabled:opacity-50"
                >
                  {busy === "practice" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />} Try a new question
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </article>
  );
}
