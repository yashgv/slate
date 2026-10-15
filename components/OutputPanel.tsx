"use client";

import * as React from "react";
import { AlertTriangle, Code2, Download, Loader2, MonitorPlay } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { PanelHeader } from "@/components/PanelHeader";
import { cn } from "@/lib/utils";

export type RenderJob = {
  id: string;
  status: "queued" | "rendering" | "done" | "error";
  progress: number;
  message?: string;
  video_url?: string | null;
  images?: { scene: string; url: string }[];
  code_url?: string | null;
  error?: string | null;
  logs?: string | null;
  /** Scenes a lenient render dropped because they still crashed. */
  skipped?: { scene: string; error: string }[];
};

/** Seconds since `active` last became true; ticks while it stays true. */
function useElapsed(active: boolean) {
  const [start, setStart] = React.useState<number | null>(null);
  const [now, setNow] = React.useState(0);
  React.useEffect(() => {
    if (!active) return setStart(null);
    const t0 = Date.now();
    setStart(t0);
    setNow(t0);
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [active]);
  return start ? Math.max(0, Math.round((now - start) / 1000)) : 0;
}

function formatElapsed(s: number) {
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
}

function download(name: string, text: string) {
  const blob = new Blob([text], { type: "text/x-python" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

const STATUS_STYLE: Record<RenderJob["status"], string> = {
  queued: "border-border text-muted-foreground",
  rendering: "border-primary/40 bg-primary/10 text-primary",
  done: "border-success/40 bg-success/10 text-success",
  error: "border-destructive/40 bg-destructive/10 text-destructive",
};

export function OutputPanel({
  job,
  code,
  codeModel,
  title,
  stage,
  busy,
  error,
}: {
  job: RenderJob | null;
  code: string | null;
  codeModel?: string | null;
  title: string;
  stage: string;
  busy: boolean;
  error?: string | null;
}) {
  const images = job?.images ?? [];
  const elapsed = useElapsed(busy);
  const jobActive = job?.status === "queued" || job?.status === "rendering";
  const failed = job?.status === "error";
  const fileBase = title.replace(/\W+/g, "_") || "kinema";

  return (
    <Card className="flex min-h-[480px] flex-col overflow-hidden lg:h-full lg:min-h-0">
      <PanelHeader step={3} title="Render" subtitle="Your video, key frames and source">
        {job && (
          <span
            className={cn(
              "rounded-full border px-2 py-0.5 font-mono text-[11px] capitalize",
              STATUS_STYLE[job.status],
            )}
          >
            {job.status}
          </span>
        )}
      </PanelHeader>

      <CardContent className="scroll-thin flex flex-1 flex-col gap-4 overflow-y-auto">
        {busy && (
          <div className="space-y-3 rounded-xl border bg-background/40 p-3">
            <div className="flex items-center gap-2 text-xs">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
              <span className="truncate">{stage}</span>
              <span className="ml-auto font-mono tabular-nums text-muted-foreground">
                {formatElapsed(elapsed)}
              </span>
            </div>
            {jobActive && job?.message && (
              <p className="truncate pl-5 font-mono text-[11px] text-muted-foreground">{job.message}</p>
            )}
            <Progress value={jobActive ? Math.max(job?.progress ?? 0, 4) : 4} />
            <div className="shimmer aspect-video rounded-lg border bg-secondary/30" />
          </div>
        )}

        {!job && !busy && !error && (
          <div className="flex flex-1 flex-col items-center justify-center px-6 pb-10 text-center">
            <div className="grid h-12 w-12 place-items-center rounded-2xl border bg-secondary/40">
              <MonitorPlay className="h-5 w-5 text-muted-foreground" />
            </div>
            <p className="mt-4 font-display text-sm font-medium">Nothing rendered yet</p>
            <p className="mt-1 max-w-xs text-xs leading-relaxed text-muted-foreground">
              Approve a storyboard and the finished MP4, a key frame per scene, and the Manim source land here.
            </p>
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span className="break-words">{error}</span>
          </div>
        )}

        {failed && !busy && (
          <div className="space-y-2 rounded-xl border border-destructive/40 bg-destructive/5 p-3">
            <p className="flex items-center gap-2 text-xs font-medium text-destructive">
              <AlertTriangle className="h-3.5 w-3.5" /> Last render error
            </p>
            <pre className="scroll-thin max-h-48 overflow-auto whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-destructive/90">
              {job?.error || "Unknown error"}
            </pre>
          </div>
        )}

        {job?.video_url && (
          <div className="space-y-2">
            <div className="rounded-xl bg-brand p-px shadow-[0_20px_60px_-20px_hsl(var(--primary)/0.45)]">
              {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
              <video src={job.video_url} controls playsInline autoPlay muted loop className="w-full rounded-[11px] bg-black" />
            </div>
            <div className="flex gap-2">
              <Button asChild size="sm" variant="secondary" className="flex-1">
                <a href={job.video_url} download={fileBase + ".mp4"}>
                  <Download className="h-3.5 w-3.5" /> MP4
                </a>
              </Button>
              {code && (
                <Button size="sm" variant="secondary" className="flex-1" onClick={() => download(fileBase + ".py", code)}>
                  <Download className="h-3.5 w-3.5" /> Source .py
                </Button>
              )}
            </div>
          </div>
        )}

        {job?.status === "done" && (job.skipped?.length ?? 0) > 0 && (
          <details className="rounded-xl border border-primary/30 bg-primary/5 p-2.5 text-xs">
            <summary className="flex cursor-pointer list-none items-center gap-1.5 text-primary">
              <AlertTriangle className="h-3.5 w-3.5" />
              Skipped {job.skipped!.length} scene{job.skipped!.length > 1 ? "s" : ""} that kept failing:{" "}
              {job.skipped!.map((x) => x.scene).join(", ")}
            </summary>
            <pre className="scroll-thin mt-2 max-h-40 overflow-auto whitespace-pre-wrap font-mono text-[10px] text-muted-foreground">
              {job.skipped!.map((x) => x.error).join("\n\n")}
            </pre>
          </details>
        )}

        {images.length > 0 && (
          <div className="space-y-2">
            <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
              Key frames · {images.length}
            </p>
            <div className="scroll-thin -mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-1">
              {images.map((img, i) => (
                <a
                  key={img.url}
                  href={img.url}
                  target="_blank"
                  rel="noreferrer"
                  className="group relative w-40 shrink-0 snap-start overflow-hidden rounded-lg border transition-colors hover:border-primary/50"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={img.url} alt={img.scene} className="aspect-video w-full object-cover transition-transform group-hover:scale-[1.03]" />
                  <span className="absolute left-1.5 top-1.5 rounded bg-black/70 px-1.5 py-0.5 font-mono text-[10px] text-white">
                    {i + 1}
                  </span>
                </a>
              ))}
            </div>
          </div>
        )}

        {/* The video is the product; the code stays one click away for debugging. */}
        {code && !busy && (
          <details className="group rounded-xl border bg-background/40 p-2.5">
            <summary className="flex cursor-pointer list-none items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
              <Code2 className="h-3.5 w-3.5" /> Manim source
              {codeModel && <span className="ml-1 truncate font-mono text-[11px]">· {codeModel}</span>}
            </summary>
            <pre className="scroll-thin mt-2 max-h-[420px] overflow-auto rounded-lg border bg-background/60 p-3 font-mono text-[11px] leading-relaxed">
              <code>{code}</code>
            </pre>
          </details>
        )}

        {job?.logs && job.status !== "done" && (
          <details className="rounded-xl border bg-background/40 p-2.5">
            <summary className="cursor-pointer list-none text-xs text-muted-foreground hover:text-foreground">
              Renderer log
            </summary>
            <pre className="scroll-thin mt-2 max-h-48 overflow-auto whitespace-pre-wrap font-mono text-[10px] text-muted-foreground">
              {job.logs}
            </pre>
          </details>
        )}
      </CardContent>
    </Card>
  );
}
