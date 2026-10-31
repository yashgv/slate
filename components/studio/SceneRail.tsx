"use client";

import { Box, MessageCircleQuestion, MousePointerClick } from "lucide-react";
import { formatTime } from "@/lib/client";
import { plannedSeconds, type LessonView } from "@/lib/lesson";
import { cn } from "@/lib/utils";
import { CheckIcon, worst } from "./CheckBadge";

/** The scene list: where you are, how long each part is, its checks, and where you asked for help. */
export function SceneRail({ lesson, current, onSelect }: { lesson: LessonView; current: number; onSelect: (i: number) => void }) {
  const plan = lesson.plan!;
  return (
    <nav aria-label="Scenes">
      <ol className="flex gap-1.5 overflow-x-auto scroll-thin pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
        {plan.scenes.map((s, i) => {
          const seg = lesson.segments.find((x) => x.scene === "Scene" + s.id);
          const skipped = lesson.skipped.some((x) => x.scene === "Scene" + s.id);
          const status = worst(lesson.checks.filter((c) => c.sceneId === s.id).map((c) => c.status));
          const asked = lesson.branches.filter((b) => b.sceneId === s.id).length;
          const color = plan.style.palette[i % plan.style.palette.length];
          const active = current === i;
          return (
            <li key={s.id} className="w-52 shrink-0 lg:w-auto">
              <button
                type="button"
                onClick={() => onSelect(i)}
                aria-current={active ? "step" : undefined}
                className={cn(
                  "group flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active ? "bg-secondary" : "hover:bg-secondary/50",
                )}
              >
                <span
                  className="figure mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded text-[10px] font-semibold"
                  style={{ background: color + (active ? "33" : "1a"), color }}
                >
                  {i + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cn("block truncate text-[13px] leading-snug", active ? "text-foreground" : "text-foreground/80")}>
                    {s.title || s.goal}
                  </span>
                  <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    <span className="figure">
                      {seg ? formatTime(seg.start) : "~" + Math.round(plannedSeconds(s)) + "s"}
                    </span>
                    {skipped && <span className="text-destructive">not rendered</span>}
                    {s.threeD && <Box className="h-3 w-3 text-violet" aria-label="3D" />}
                    {s.interactive && <MousePointerClick className="h-3 w-3" aria-label="Interactive" />}
                    {asked > 0 && (
                      <span className="flex items-center gap-0.5" title={asked + " explanation" + (asked > 1 ? "s" : "")}>
                        <MessageCircleQuestion className="h-3 w-3" aria-hidden="true" />
                        <span className="figure">{asked}</span>
                      </span>
                    )}
                  </span>
                </span>
                {status && <CheckIcon status={status} className="mt-0.5" />}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
