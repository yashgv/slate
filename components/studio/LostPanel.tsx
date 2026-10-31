"use client";

import * as React from "react";
import { ArrowLeft, Clapperboard, Eye, Footprints, Lightbulb, ListOrdered, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MathText, Tex } from "@/components/math/Tex";
import { api, formatTime, lessonFileUrl } from "@/lib/client";
import { beatAt, EXPLAIN_MODES, type Branch, type ExplainMode, type LessonView } from "@/lib/lesson";
import { summarize } from "@/lib/math/checks";
import type { Scene } from "@/lib/schema";
import { cn } from "@/lib/utils";
import { CheckIcon } from "./CheckBadge";
import { QuestionCard } from "./QuestionCard";

const SHORT: Record<ExplainMode, string> = { intuitive: "Intuition", visual: "Picture", steps: "Steps", example: "Example" };

const MODE_ICON: Record<ExplainMode, typeof Lightbulb> = {
  intuitive: Lightbulb,
  visual: Eye,
  steps: ListOrdered,
  example: Footprints,
};

function BranchView({
  lesson,
  branch,
  onChanged,
  onAnswer,
}: {
  lesson: LessonView;
  branch: Branch;
  onChanged: () => Promise<unknown>;
  onAnswer: (questionId: string, choice: number) => Promise<void>;
}) {
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const counts = summarize(branch.checks);
  const clip = branch.clip;

  const renderClip = async () => {
    setBusy(true);
    setError(null);
    try {
      await api("/api/lessons/" + lesson.id + "/branches/" + branch.id, { method: "POST" });
      await onChanged();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <h4 className="font-display text-base font-medium leading-snug">{branch.title}</h4>
      {branch.question && <p className="text-xs italic text-muted-foreground">You asked: &ldquo;{branch.question}&rdquo;</p>}
      <div className="space-y-2 text-sm leading-relaxed">
        {branch.body.map((p, i) => (
          <p key={i}>
            <MathText>{p}</MathText>
          </p>
        ))}
      </div>

      {branch.steps.length > 0 && (
        <ol className="tex-left space-y-0.5 rounded-lg border bg-background/40 p-2.5" aria-label="Steps">
          {branch.steps.map((s, i) => {
            const status = branch.checks.find((c) => c.latex === s.latex)?.status;
            return (
              <li key={i} className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <Tex display>{s.latex}</Tex>
                  {s.why && <p className="-mt-0.5 pb-1 text-[11px] italic text-muted-foreground">{s.why}</p>}
                </div>
                {status && <CheckIcon status={status} />}
              </li>
            );
          })}
        </ol>
      )}
      {branch.checks.length > 0 && (
        <p className={cn("text-[11px]", counts.failed ? "text-destructive" : "text-muted-foreground")}>
          {counts.failed
            ? counts.failed + " step" + (counts.failed > 1 ? "s" : "") + " failed the numerical check: read " + (counts.failed > 1 ? "them" : "it") + " with care."
            : counts.passed + " of " + branch.checks.length + " steps checked numerically" + (counts.unchecked ? ", " + counts.unchecked + " could not be checked" : "") + "."}
        </p>
      )}

      {branch.scene && (
        <div className="rounded-lg border bg-background/40 p-3 text-sm">
          <p className="flex items-center gap-1.5 text-xs font-medium">
            <Clapperboard className="h-3.5 w-3.5 text-primary" /> A new scene: {branch.scene.title || branch.scene.visual}
          </p>
          {branch.scene.visual && <p className="mt-1 text-xs text-muted-foreground">{branch.scene.visual}</p>}
          {clip?.status === "ready" && clip.file ? (
            // eslint-disable-next-line jsx-a11y/media-has-caption
            <video src={lessonFileUrl(lesson.id, clip.file)} controls playsInline className="mt-2 w-full rounded-md" style={{ background: lesson.plan?.style.background }} />
          ) : clip?.status === "queued" || clip?.status === "rendering" ? (
            <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> {clip.stage || "Rendering…"}
            </p>
          ) : lesson.isOwner ? (
            <>
              {clip?.status === "failed" && <p className="mt-2 text-xs text-destructive">{clip.error}</p>}
              <Button size="sm" variant="secondary" className="mt-2" onClick={() => void renderClip()} disabled={busy || lesson.active}>
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Clapperboard className="h-3.5 w-3.5" />}
                {clip?.status === "failed" ? "Try rendering again" : "Render this scene"}
              </Button>
              {lesson.active && !busy && <p className="mt-1 text-[11px] text-muted-foreground">Available once the lesson finishes its current step.</p>}
            </>
          ) : null}
          {error && <p className="mt-1 text-xs text-destructive">{error}</p>}
        </div>
      )}

      {branch.check && (
        <QuestionCard
          q={branch.check}
          attempts={lesson.attempts}
          canAct={lesson.isOwner}
          onAnswer={(choice) => onAnswer(branch.check!.id, choice)}
        />
      )}
      <p className="text-[10px] text-muted-foreground/70">Written by {branch.model}</p>
    </div>
  );
}

export function LostPanel({
  lesson,
  scene,
  index,
  at,
  initialQuestion,
  onBack,
  reload,
  onAnswer,
}: {
  lesson: LessonView;
  scene: Scene;
  index: number;
  /** Seconds into the scene where the learner paused, if a video is playing. */
  at: number | null;
  initialQuestion: string;
  onBack: () => void;
  reload: () => Promise<unknown>;
  onAnswer: (questionId: string, choice: number) => Promise<void>;
}) {
  const branches = lesson.branches.filter((b) => b.sceneId === scene.id);
  const [selected, setSelected] = React.useState<string | "original" | "new">(branches.length ? branches[branches.length - 1].id : "new");
  const [question, setQuestion] = React.useState(initialQuestion);
  const [busy, setBusy] = React.useState<ExplainMode | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    setQuestion(initialQuestion);
    if (initialQuestion) setSelected("new");
  }, [initialQuestion, scene.id]);

  const seg = lesson.segments.find((s) => s.scene === "Scene" + scene.id);
  const beat = beatAt(scene, at, seg?.duration ?? null);
  const current = branches.find((b) => b.id === selected);

  const ask = async (mode: ExplainMode) => {
    setBusy(mode);
    setError(null);
    try {
      const { branch } = await api<{ branch: Branch }>("/api/lessons/" + lesson.id + "/explain", {
        method: "POST",
        json: { sceneId: scene.id, at, mode, question },
      });
      await reload();
      setSelected(branch.id);
      setQuestion("");
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  };

  const remove = async (id: string) => {
    if (!confirm("Delete this explanation?")) return;
    try {
      await api("/api/lessons/" + lesson.id + "/branches/" + id, { method: "DELETE" });
      await reload();
      setSelected("new");
    } catch (e: any) {
      setError(e.message);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-primary/30 bg-primary/[0.06] p-3">
        <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-primary">
          Scene {index + 1}
          {at != null ? " · " + formatTime(at) : ""}
        </p>
        <p className="mt-0.5 text-sm font-medium">{scene.title || scene.goal}</p>
        {beat?.detail && <p className="mt-1 text-xs leading-relaxed text-muted-foreground">On screen: {beat.detail}</p>}
      </div>

      {/* Versions of this scene's explanation: the original is always one click away. */}
      <div className="flex gap-1 overflow-x-auto scroll-thin pb-1" role="tablist" aria-label="Explanations of this scene">
        {[
          { id: "original", label: "Original" },
          ...branches.map((b, i) => ({ id: b.id, label: SHORT[b.mode] + " " + (i + 1) })),
          ...(lesson.isOwner ? [{ id: "new", label: "+ Ask" }] : []),
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={selected === t.id}
            onClick={() => setSelected(t.id)}
            className={cn(
              "shrink-0 rounded-md px-2.5 py-1 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              selected === t.id ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {selected === "original" && (
        <div className="space-y-2 text-sm leading-relaxed">
          <p>{scene.goal}</p>
          {scene.visual && <p className="text-muted-foreground">{scene.visual}</p>}
          {scene.derivation.length > 0 && (
            <div className="tex-left rounded-lg border bg-background/40 p-2.5">
              {scene.derivation.map((d, i) => (
                <Tex key={i} display>
                  {d.latex}
                </Tex>
              ))}
            </div>
          )}
        </div>
      )}

      {selected === "new" && lesson.isOwner && (
        <div className="space-y-3">
          <div>
            <label htmlFor="lost-q" className="text-xs font-medium">
              What&apos;s confusing? <span className="font-normal text-muted-foreground">(optional)</span>
            </label>
            <textarea
              id="lost-q"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              maxLength={600}
              rows={3}
              placeholder="e.g. Why can we cancel the h? Isn't it going to zero?"
              className="mt-1 w-full resize-none rounded-lg border border-input bg-background/60 px-3 py-2 text-sm outline-none focus-visible:border-primary/60 focus-visible:ring-2 focus-visible:ring-primary/20"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            {EXPLAIN_MODES.map((m) => {
              const Icon = MODE_ICON[m.value];
              return (
                <button
                  key={m.value}
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void ask(m.value)}
                  className="flex flex-col items-start gap-1 rounded-lg border p-2.5 text-left transition-colors hover:border-primary/40 hover:bg-primary/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                >
                  <span className="flex items-center gap-1.5 text-xs font-medium">
                    {busy === m.value ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Icon className="h-3.5 w-3.5 text-primary" />}
                    {m.label}
                  </span>
                  <span className="text-[11px] leading-snug text-muted-foreground">{m.hint}</span>
                </button>
              );
            })}
          </div>
          {busy && <p className="text-xs text-muted-foreground" aria-live="polite">Writing an explanation of this scene and checking its maths…</p>}
          {error && (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}
        </div>
      )}

      {current && (
        <>
          <BranchView lesson={lesson} branch={current} onChanged={reload} onAnswer={onAnswer} />
          {lesson.isOwner && (
            <button type="button" onClick={() => void remove(current.id)} className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-destructive">
              <Trash2 className="h-3 w-3" /> Delete this explanation
            </button>
          )}
        </>
      )}

      <Button variant="outline" className="w-full" onClick={onBack}>
        <ArrowLeft className="h-4 w-4" /> Back to the lesson{at != null ? " at " + formatTime(at) : ""}
      </Button>
    </div>
  );
}
