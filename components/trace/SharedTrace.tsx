"use client";

import * as React from "react";
import { TraceView } from "@/components/trace/TraceView";
import { api, trackEvent } from "@/lib/client";
import type { PracticeResult } from "@/lib/trace/engine";
import type { SharedTraceView } from "@/lib/trace/view";

/** A shared explanation: read it, play with it, try the challenge. No account needed. */
export function SharedTrace({ view, embed = false }: { view: SharedTraceView; embed?: boolean }) {
  const [attempts, setAttempts] = React.useState<{ answer: string; correct: boolean }[]>([]);
  const [answerLatex, setAnswerLatex] = React.useState<string | null>(null);
  React.useEffect(() => {
    trackEvent("share_opened", { source: embed ? "embed" : "page" });
  }, [embed]);
  const check = async (_index: number, answer: string) => {
    const r = await api<{ result: PracticeResult & { answerLatex: string | null } }>("/api/share/" + view.token, { method: "POST", json: { answer } });
    setAttempts((a) => [...a, { answer, correct: r.result.correct }]);
    if (r.result.answerLatex) setAnswerLatex(r.result.answerLatex);
    return { result: r.result, answerLatex: r.result.answerLatex };
  };
  const c = view.challenge;
  return (
    <TraceView
      diagnosis={view.diagnosis}
      mode="shared"
      practice={c ? [{ index: 0, prompt: "Your turn: " + c.prompt.charAt(0).toLowerCase() + c.prompt.slice(1), latex: c.latex, hints: c.hints, attempts, solved: attempts.some((a) => a.correct), answerLatex }] : []}
      onCheck={check}
    />
  );
}
