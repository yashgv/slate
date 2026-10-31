import { Loader2 } from "lucide-react";
import type { LessonStatus } from "@/lib/lesson";
import { cn } from "@/lib/utils";

const LABEL: Record<LessonStatus, string> = {
  draft: "Starting",
  planning: "Storyboarding",
  planned: "Storyboard",
  rendering: "Rendering",
  ready: "Ready",
  failed: "Failed",
};

const TONE: Record<LessonStatus, string> = {
  draft: "border-border text-muted-foreground",
  planning: "border-primary/40 bg-primary/10 text-primary",
  planned: "border-border text-foreground/80",
  rendering: "border-primary/40 bg-primary/10 text-primary",
  ready: "border-success/40 bg-success/10 text-success",
  failed: "border-destructive/40 bg-destructive/10 text-destructive",
};

export function StatusPill({ status, className }: { status: LessonStatus; className?: string }) {
  const busy = status === "planning" || status === "rendering" || status === "draft";
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium", TONE[status], className)}>
      {busy && <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />}
      {LABEL[status]}
    </span>
  );
}
