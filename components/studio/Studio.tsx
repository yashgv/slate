"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Check, HelpCircle, Link2, Play, RefreshCw, Share2, Square, Trash2, X } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { RemixButton } from "@/components/gallery/RemixButton";
import { AddToCollection } from "@/components/library/AddToCollection";
import { ShareDialog } from "@/components/library/ShareDialog";
import { StatusPill } from "@/components/StatusPill";
import { Button } from "@/components/ui/button";
import { api, isWorking, lessonFileUrl, setShareToken, useLesson } from "@/lib/client";
import type { LessonView, QuizAttempt } from "@/lib/lesson";
import { summarize } from "@/lib/math/checks";
import type { Plan } from "@/lib/schema";
import { cn } from "@/lib/utils";
import { ChecksPanel } from "./ChecksPanel";
import { DerivationPanel } from "./DerivationPanel";
import { Diagnostics } from "./Diagnostics";
import { ExplorePanel } from "./ExplorePanel";
import { LostPanel } from "./LostPanel";
import { PipelineProgress } from "./PipelineProgress";
import { Player, type PlayerHandle } from "./Player";
import { QuizSection } from "./QuizSection";
import { SceneRail } from "./SceneRail";
import { StoryboardEditor } from "./StoryboardEditor";
import { StoryboardPreview } from "./StoryboardPreview";

type Tab = "derivation" | "explore" | "checks" | "lost" | "storyboard";
type Lost = { sceneIndex: number; at: number | null; question: string; resume: boolean };

function Notice({ tone, children, onDismiss }: { tone: "error" | "info"; children: React.ReactNode; onDismiss?: () => void }) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-sm",
        tone === "error" ? "border-destructive/40 bg-destructive/10 text-destructive" : "border-warning/40 bg-warning/10 text-foreground",
      )}
    >
      <AlertTriangle className={cn("mt-0.5 h-4 w-4 shrink-0", tone === "info" && "text-warning")} aria-hidden="true" />
      <div className="min-w-0 flex-1 whitespace-pre-line break-words">{children}</div>
      {onDismiss && (
        <button type="button" onClick={onDismiss} aria-label="Dismiss" className="-mr-1 rounded p-0.5 opacity-70 hover:opacity-100">
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

/** shareToken: this page was opened through a share link (/l/<token>), read-only. */
export function Studio({ id, shareToken = null }: { id: string; shareToken?: string | null }) {
  // Set before the first request, so the lesson and its files are authorised by the link.
  setShareToken(shareToken);
  const router = useRouter();
  const { lesson, setLesson, error, reload } = useLesson(id);
  const [sharing, setSharing] = React.useState(false);
  const player = React.useRef<PlayerHandle>(null);
  const [scene, setScene] = React.useState(0);
  const [tab, setTab] = React.useState<Tab>("derivation");
  const [lost, setLost] = React.useState<Lost | null>(null);
  const [acting, setActing] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [toast, setToast] = React.useState<string | null>(null);
  const [dismissed, setDismissed] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  React.useEffect(() => {
    if (lesson?.plan) document.title = lesson.plan.title + " · Slate";
  }, [lesson?.plan?.title]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!lesson) {
    if (error) {
      return (
        <div className="flex min-h-screen flex-col">
          <AppHeader />
          <main id="main" className="mx-auto max-w-md flex-1 px-6 py-24 text-center">
            <p className="font-display text-xl">{error.status === 404 ? "This lesson isn't here." : "Could not load the lesson."}</p>
            <p className="mt-2 text-sm text-muted-foreground">
              {error.status === 404
                ? shareToken
                  ? "This link has been turned off or has expired. Ask the person who shared it for a new one."
                  : "It may have been deleted, or it belongs to someone who hasn't shared it."
                : error.message}
            </p>
            <Button asChild variant="secondary" className="mt-6">
              <Link href="/">Back to Slate</Link>
            </Button>
          </main>
        </div>
      );
    }
    return (
      <div className="flex min-h-screen flex-col">
        <AppHeader />
        <main id="main" className="mx-auto w-full max-w-4xl flex-1 space-y-4 p-6" aria-busy="true" aria-label="Loading lesson">
          <div className="shimmer h-8 w-2/3 rounded-lg bg-card/60" />
          <div className="shimmer aspect-video rounded-2xl border bg-card/40" />
        </main>
      </div>
    );
  }

  const plan = lesson.plan;
  const working = isWorking(lesson);
  const idx = plan ? Math.min(scene, plan.scenes.length - 1) : 0;
  const current = plan?.scenes[idx];
  const counts = summarize(lesson.checks);
  const owner = lesson.isOwner;

  const run = async (name: string, fn: () => Promise<LessonView | void>) => {
    setActing(name);
    setActionError(null);
    try {
      const next = await fn();
      if (next) setLesson(next);
    } catch (e: any) {
      setActionError(e.message);
    } finally {
      setActing(null);
    }
  };

  // Re-rendering an up-to-date video asks for a new take; after a storyboard edit only the changed scenes are redone.
  const render = () =>
    run("render", () => api<LessonView>("/api/lessons/" + id + "/render", { method: "POST", json: { fresh: Boolean(lesson?.video && !lesson.stale) } }));
  const cancel = () =>
    run("cancel", async () => {
      await api("/api/lessons/" + id + "/render", { method: "DELETE" });
      await reload();
    });
  const replan = () => run("replan", () => api<LessonView>("/api/lessons/" + id + "/plan", { method: "POST", json: {} }));
  const onShareChange = (active: boolean) => setLesson((l) => (l && l.shared !== active ? { ...l, shared: active } : l));
  const remove = () => {
    if (!confirm("Delete this lesson and its video? This cannot be undone.")) return;
    void run("delete", async () => {
      await api("/api/lessons/" + id, { method: "DELETE" });
      router.push("/");
    });
  };
  const savePlan = async (p: Plan) => setLesson(await api<LessonView>("/api/lessons/" + id, { method: "PATCH", json: { plan: p } }));
  const redraftScene = async (i: number, note: string) =>
    setLesson(await api<LessonView>("/api/lessons/" + id + "/plan", { method: "POST", json: { sceneIndex: i, note } }));
  const answer = async (questionId: string, choice: number) => {
    const r = await api<{ correct: boolean; attempts: QuizAttempt[] }>("/api/lessons/" + id + "/quiz", {
      method: "POST",
      json: { action: "answer", questionId, choice },
    });
    setLesson((l) => (l ? { ...l, attempts: r.attempts } : l));
  };

  /** Follow the video: the scene under the playhead is the current scene. */
  const onTime = (t: number) => {
    if (!plan) return;
    const seg = lesson.segments.find((s) => t >= s.start && t < s.start + s.duration);
    if (!seg) return;
    const i = plan.scenes.findIndex((s) => "Scene" + s.id === seg.scene);
    if (i >= 0 && i !== scene) setScene(i);
  };
  const selectScene = (i: number) => {
    setScene(i);
    const seg = plan && lesson.segments.find((s) => s.scene === "Scene" + plan.scenes[i].id);
    if (seg) player.current?.seek(seg.start + 0.01);
    if (lost) setLost({ ...lost, sceneIndex: i, at: null, question: "" });
  };
  const openLost = (question = "", sceneIndex = idx) => {
    const t = player.current?.time() ?? null;
    const seg = plan && lesson.segments.find((s) => s.scene === "Scene" + plan.scenes[sceneIndex].id);
    const resume = player.current?.playing() ?? false;
    player.current?.pause();
    setScene(sceneIndex);
    setLost({ sceneIndex, at: seg && t != null && sceneIndex === idx ? Math.max(0, t - seg.start) : null, question, resume });
    setTab("lost");
  };
  const closeLost = () => {
    const resume = lost?.resume;
    setLost(null);
    setTab("derivation");
    if (resume) player.current?.play();
  };

  const tabs: { id: Tab; label: string; badge?: string; tone?: string }[] = plan
    ? [
        { id: "derivation", label: "Derivation" },
        { id: "explore", label: "Explore", badge: String(plan.scenes.filter((s) => s.interactive).length || "") },
        {
          id: "checks",
          label: "Math checks",
          badge: counts.failed ? String(counts.failed) : counts.warning ? String(counts.warning) : "",
          tone: counts.failed ? "bg-destructive/20 text-destructive" : "bg-warning/20 text-warning",
        },
        { id: "lost", label: "Help", badge: String(lesson.branches.length || "") },
        ...(owner ? [{ id: "storyboard" as Tab, label: "Storyboard" }] : []),
      ]
    : [];

  return (
    <div className="flex h-dvh flex-col">
      <AppHeader>
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span className="text-border" aria-hidden="true">/</span>
          <h1 className="truncate text-sm font-medium">{plan?.title ?? (lesson.prompt || "New lesson")}</h1>
          <StatusPill status={lesson.status} className="hidden shrink-0 sm:inline-flex" />
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {!owner && shareToken && plan && <RemixButton token={shareToken} label="Remix this lesson" />}
          {owner && lesson.active && (
            <Button size="sm" variant="ghost" onClick={() => void cancel()} disabled={acting === "cancel"}>
              <Square className="h-3 w-3 fill-current" /> <span className="hidden sm:inline">Cancel</span>
            </Button>
          )}
          {owner && plan && !working && (
            <Button size="sm" variant={lesson.video && !lesson.stale ? "ghost" : "brand"} onClick={() => void render()} disabled={acting === "render"}>
              {lesson.video ? <RefreshCw className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 fill-current" />}
              <span className="hidden sm:inline">{lesson.video ? "Re-render" : "Render video"}</span>
            </Button>
          )}
          {owner && (
            <div className="hidden md:block">
              <AddToCollection item={{ type: "lesson", id }} />
            </div>
          )}
          {owner && (
            <Button size="sm" variant="ghost" onClick={() => setSharing(true)} title={lesson.shared ? "Shared: manage links" : "Private: create a view-only link"}>
              {lesson.shared ? <Link2 className="h-3.5 w-3.5 text-success" /> : <Share2 className="h-3.5 w-3.5" />}
              <span className="hidden md:inline">{lesson.shared ? "Shared" : "Share"}</span>
            </Button>
          )}
          {owner && (
            <Button size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground hover:text-destructive" onClick={remove} aria-label="Delete lesson">
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </AppHeader>

      <main id="main" className="min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden lg:grid lg:grid-cols-[15rem_minmax(0,1fr)_26rem] lg:overflow-hidden">
        {plan && (
          <aside className="hidden overflow-y-auto border-r border-border/60 p-2.5 scroll-thin lg:block">
            <SceneRail lesson={lesson} current={idx} onSelect={selectScene} />
          </aside>
        )}

        <section className={cn("min-w-0 scroll-thin lg:overflow-y-auto", !plan && "lg:col-span-3")}>
          <div className={cn("mx-auto space-y-4 p-4 sm:p-6", plan ? "max-w-4xl" : "max-w-2xl pt-12")}>
            {actionError && <Notice tone="error" onDismiss={() => setActionError(null)}>{actionError}</Notice>}
            {lesson.remixOf && (
              <p className="text-xs text-muted-foreground">
                Remixed from{" "}
                <Link href={"/l/" + lesson.remixOf.token} className="text-foreground/80 underline-offset-2 hover:underline">
                  {lesson.remixOf.title}
                </Link>
                {owner && " \u00b7 edit the storyboard, then re-render: unchanged scenes are reused."}
              </p>
            )}
            {lesson.error && !working && dismissed !== lesson.error && (
              <Notice tone={/cancelled/i.test(lesson.error) ? "info" : "error"} onDismiss={() => setDismissed(lesson.error)}>
                {lesson.error}
              </Notice>
            )}
            {!working && lesson.error && dismissed !== lesson.error && <Diagnostics items={lesson.diagnostics ?? []} />}
            {lesson.stale && lesson.video && !working && (
              <Notice tone="info">The storyboard changed after this video was rendered, so the video may not match it. Re-render to update it.</Notice>
            )}

            {working && (lesson.status === "planning" || lesson.status === "rendering" || lesson.status === "draft") && (
              <PipelineProgress lesson={lesson} onCancel={owner && lesson.active ? () => void cancel() : undefined} compact={Boolean(lesson.video)} />
            )}
            {working && lesson.status === "rendering" && <Diagnostics items={lesson.diagnostics ?? []} title="Repairs so far" />}

            {!plan && !working && (
              <div className="rounded-2xl border bg-card/60 p-6 text-center">
                <p className="font-display text-lg">No storyboard yet.</p>
                {owner && (
                  <Button className="mt-4" variant="brand" onClick={() => void replan()} disabled={acting === "replan"}>
                    <RefreshCw className="h-4 w-4" /> Try again
                  </Button>
                )}
              </div>
            )}

            {!plan && working && (
              <div className="space-y-2" aria-hidden="true">
                {[0.9, 0.7, 0.8].map((w, i) => (
                  <div key={i} className="shimmer h-16 rounded-xl border bg-card/40" style={{ width: w * 100 + "%" }} />
                ))}
              </div>
            )}

            {plan && lesson.video && (
              <Player
                ref={player}
                src={lessonFileUrl(id, lesson.video.file)}
                poster={lesson.frames[0] ? lessonFileUrl(id, lesson.frames[0].file) : undefined}
                downloadHref={lessonFileUrl(id, lesson.video.file, true)}
                segments={lesson.segments}
                titles={Object.fromEntries(plan.scenes.map((s) => ["Scene" + s.id, s.title || s.goal]))}
                colors={plan.style.palette}
                background={plan.style.background}
                aspect={lesson.options.aspect}
                onTime={onTime}
              />
            )}

            {plan && !lesson.video && (
              <>
                <StoryboardPreview plan={plan} checks={lesson.checks} current={idx} onSelect={setScene} />
                {owner && !working && (
                  <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-primary/30 bg-primary/[0.05] p-4">
                    <div className="min-w-0 flex-1 text-sm">
                      <p className="font-medium">Happy with the storyboard?</p>
                      <p className="text-xs text-muted-foreground">
                        {counts.failed
                          ? counts.failed + " math check" + (counts.failed > 1 ? "s" : "") + " failed: review them in Math checks before rendering."
                          : "Edit any scene in the Storyboard tab, or render it now."}
                      </p>
                    </div>
                    <Button variant="brand" onClick={() => void render()} disabled={acting === "render"}>
                      <Play className="h-4 w-4 fill-current" /> Render video
                    </Button>
                  </div>
                )}
              </>
            )}

            {plan && current && (
              <div className="flex flex-wrap items-center gap-3">
                {owner || lesson.branches.length ? (
                  <Button variant="outline" onClick={() => openLost()} className="border-primary/40 hover:bg-primary/10">
                    <HelpCircle className="h-4 w-4 text-primary" /> I&apos;m lost here
                  </Button>
                ) : null}
                <p className="text-xs text-muted-foreground">
                  {lesson.video ? "Pause at the moment that loses you and ask about exactly that step." : "Ask about any scene, even before the video exists."}
                </p>
              </div>
            )}

            {plan && (
              <div className="lg:hidden">
                <SceneRail lesson={lesson} current={idx} onSelect={selectScene} />
              </div>
            )}

            {plan && (lesson.video || lesson.quiz) && (
              <QuizSection
                lesson={lesson}
                reload={reload}
                onAnswer={answer}
                onRewatch={(sceneId) => selectScene(Math.max(0, plan.scenes.findIndex((s) => s.id === sceneId)))}
                onExplain={(sceneId, ctx) => openLost(ctx, Math.max(0, plan.scenes.findIndex((s) => s.id === sceneId)))}
              />
            )}
          </div>
        </section>

        {plan && current && (
          <aside className="flex min-h-0 flex-col border-t border-border/60 bg-card/40 lg:border-l lg:border-t-0" aria-label="Lesson panel">
            <div role="tablist" aria-label="Lesson panel" className="flex shrink-0 gap-0.5 overflow-x-auto border-b border-border/60 px-2 pt-2 scroll-thin">
              {tabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  id={"tab-" + t.id}
                  aria-selected={tab === t.id}
                  aria-controls="panel-body"
                  onClick={() => (t.id === "lost" && !lost ? openLost() : setTab(t.id))}
                  className={cn(
                    "-mb-px flex shrink-0 items-center gap-1.5 border-b-2 px-2.5 pb-2 pt-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    tab === t.id ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
                  )}
                >
                  {t.label}
                  {t.badge && <span className={cn("figure rounded-full px-1.5 text-[10px]", t.tone ?? "bg-secondary text-muted-foreground")}>{t.badge}</span>}
                </button>
              ))}
            </div>
            <div id="panel-body" role="tabpanel" aria-labelledby={"tab-" + tab} className="min-h-0 flex-1 overflow-y-auto p-4 scroll-thin">
              {tab === "derivation" && (
                <DerivationPanel plan={plan} scene={current} index={idx} checks={lesson.checks} onLost={owner ? (q) => openLost(q) : undefined} />
              )}
              {tab === "explore" && <ExplorePanel plan={plan} scene={current} onPick={selectScene} />}
              {tab === "checks" && <ChecksPanel checks={lesson.checks} plan={plan} review={lesson.review} focusScene={current.id} />}
              {tab === "lost" && lost && (
                <LostPanel
                  lesson={lesson}
                  scene={plan.scenes[lost.sceneIndex] ?? current}
                  index={lost.sceneIndex}
                  at={lost.at}
                  initialQuestion={lost.question}
                  onBack={closeLost}
                  reload={reload}
                  onAnswer={answer}
                />
              )}
              {tab === "storyboard" && owner && (
                <StoryboardEditor
                  plan={plan}
                  canEdit={owner}
                  locked={working}
                  onSave={savePlan}
                  onRedraftScene={redraftScene}
                  onRedraftAll={replan}
                />
              )}
            </div>
          </aside>
        )}
      </main>

      {sharing && <ShareDialog base={"/api/lessons/" + id} onClose={() => setSharing(false)} onChange={onShareChange} />}

      {toast && (
        <div role="status" className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full border bg-popover px-4 py-2 text-sm shadow-lg">
          <Check className="h-4 w-4 text-success" /> {toast}
        </div>
      )}
    </div>
  );
}
