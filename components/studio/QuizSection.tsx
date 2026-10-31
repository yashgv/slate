"use client";

import * as React from "react";
import { GraduationCap, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client";
import type { LessonView, QuizAttempt } from "@/lib/lesson";
import { QuestionCard } from "./QuestionCard";

/**
 * The understanding check. Scores come only from answers recorded on the
 * server, first try per question: nothing is estimated or invented.
 */
export function QuizSection({
  lesson,
  reload,
  onAnswer,
  onRewatch,
  onExplain,
}: {
  lesson: LessonView;
  reload: () => Promise<unknown>;
  onAnswer: (questionId: string, choice: number) => Promise<void>;
  onRewatch: (sceneId: number) => void;
  onExplain: (sceneId: number, context: string) => void;
}) {
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const plan = lesson.plan!;
  const quiz = lesson.quiz;

  const generate = async () => {
    setBusy(true);
    setError(null);
    try {
      await api("/api/lessons/" + lesson.id + "/quiz", { method: "POST", json: { action: "generate" } });
      await reload();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const practice = async (questionId: string, choice: number) => {
    await api("/api/lessons/" + lesson.id + "/quiz", { method: "POST", json: { action: "practice", questionId, choice } });
    await reload();
  };

  const firstTry = (attempts: QuizAttempt[], id: string) => attempts.find((a) => a.questionId === id);
  const questions = quiz?.questions ?? [];
  const answered = questions.filter((q) => firstTry(lesson.attempts, q.id));
  const right = answered.filter((q) => firstTry(lesson.attempts, q.id)!.correct).length;

  return (
    <section aria-labelledby="quiz-title" className="rounded-2xl border bg-card/40 p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-3">
        <GraduationCap className="h-5 w-5 text-primary" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <h2 id="quiz-title" className="font-display text-lg font-medium">
            Check your understanding
          </h2>
          <p className="text-xs text-muted-foreground">
            {questions.length
              ? answered.length
                ? right + " of " + answered.length + " answered right on the first try"
                : questions.length + " questions: a concept, an application, and a common trap"
              : "Three short questions on what this lesson should have made clear."}
          </p>
        </div>
        {lesson.isOwner && (
          <Button variant={questions.length ? "ghost" : "brand"} size="sm" onClick={() => void generate()} disabled={busy}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : questions.length ? <RefreshCw className="h-3.5 w-3.5" /> : null}
            {busy ? "Writing questions…" : questions.length ? "New set" : "Start the check"}
          </Button>
        )}
      </div>

      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      )}

      {questions.length > 0 && (
        <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-2">
          {questions.map((q, i) => {
            const idx = plan.scenes.findIndex((s) => s.id === q.sceneId);
            return (
              <QuestionCard
                key={q.id}
                q={q}
                number={i + 1}
                attempts={lesson.attempts}
                canAct={lesson.isOwner}
                sceneLabel={idx >= 0 ? "Scene " + (idx + 1) + " · " + plan.scenes[idx].title : undefined}
                onAnswer={(choice) => onAnswer(q.id, choice)}
                onRewatch={q.sceneId != null ? () => onRewatch(q.sceneId!) : undefined}
                onExplain={q.sceneId != null ? (ctx) => onExplain(q.sceneId!, ctx) : undefined}
                onPractice={(choice) => practice(q.id, choice)}
              />
            );
          })}
        </div>
      )}
    </section>
  );
}
