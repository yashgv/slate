"use client";

import * as React from "react";
import { Check, Loader2, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatTime } from "@/lib/client";
import type { LessonView } from "@/lib/lesson";

/**
 * What the server is doing, from the lesson's own event log: the steps done,
 * the step now, and how long it has taken. No percentage: the pipeline
 * cannot know how many repair rounds a video will need, so it does not guess.
 */
export function PipelineProgress({ lesson, onCancel, compact = false }: { lesson: LessonView; onCancel?: () => void; compact?: boolean }) {
  const [now, setNow] = React.useState(Date.now());
  React.useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // This run's events: everything after the last settled state.
  const settle = /^(Lesson created|Storyboard ready|Video ready)$|cancelled|failed|interrupted/i;
  let from = 0;
  lesson.log.forEach((e, i) => {
    if (settle.test(e.stage) && i < lesson.log.length - 1) from = i + 1;
  });
  const events = lesson.log.slice(from);
  const started = events[0] ? new Date(events[0].at).getTime() : now;
  const stage = lesson.stage || events[events.length - 1]?.stage || "Working…";
  const done = events.slice(0, -1).filter((e) => e.stage !== stage);

  return (
    <div className="rounded-2xl border bg-card/60 p-5" aria-live="polite">
      <div className="flex items-start gap-3">
        <Loader2 className="mt-0.5 h-5 w-5 shrink-0 animate-spin text-primary" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="font-medium">{stage}</p>
          <p className="figure mt-0.5 text-xs text-muted-foreground">
            {formatTime((now - started) / 1000)} elapsed
            {lesson.queue != null && lesson.queue > 0 ? " · " + lesson.queue + " ahead in the queue" : ""}
          </p>
        </div>
        {onCancel && (
          <Button variant="ghost" size="sm" onClick={onCancel} className="shrink-0">
            <Square className="h-3 w-3 fill-current" /> Cancel
          </Button>
        )}
      </div>
      {!compact && done.length > 0 && (
        <ol className="mt-4 space-y-1.5 border-l border-border pl-4">
          {done.slice(-8).map((e, i) => (
            <li key={i} className="flex items-center gap-2 text-xs text-muted-foreground">
              <Check className="h-3 w-3 text-success" aria-hidden="true" />
              {e.stage}
            </li>
          ))}
        </ol>
      )}
      {!compact && lesson.status === "rendering" && (
        <p className="mt-4 text-[11px] leading-relaxed text-muted-foreground">
          Every scene&apos;s code is run and repaired before the real render, then each rendered scene is reviewed. On a small
          server this can take several minutes. You can leave this page: the lesson keeps going, and you can explore the storyboard
          meanwhile.
        </p>
      )}
    </div>
  );
}
