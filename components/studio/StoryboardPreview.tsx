"use client";

import { Box, MousePointerClick } from "lucide-react";
import { Tex } from "@/components/math/Tex";
import type { MathCheck } from "@/lib/math/checks";
import type { Plan } from "@/lib/schema";
import { cn } from "@/lib/utils";
import { CheckIcon, worst } from "./CheckBadge";

/** The storyboard as a reader sees it, before (or while) the video exists. */
export function StoryboardPreview({
  plan,
  checks,
  current,
  onSelect,
}: {
  plan: Plan;
  checks: MathCheck[];
  current: number;
  onSelect: (i: number) => void;
}) {
  return (
    <div className="rounded-2xl border bg-card/60 p-5 sm:p-6">
      <div className="max-w-2xl">
        <p className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.1em] text-muted-foreground">
          <span className="flex gap-0.5" aria-hidden="true">
            {plan.style.palette.map((c) => (
              <span key={c} className="h-2 w-2 rounded-full" style={{ background: c }} />
            ))}
          </span>
          Storyboard · {plan.scenes.length} scenes
        </p>
        <h2 className="mt-2 font-display text-2xl font-medium leading-tight">{plan.title}</h2>
        {plan.insight && <p className="mt-2 text-[15px] leading-relaxed text-foreground/85">{plan.insight}</p>}
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{plan.story}</p>
      </div>

      <ol className="mt-6 grid gap-2 sm:grid-cols-2">
        {plan.scenes.map((s, i) => {
          const status = worst(checks.filter((c) => c.sceneId === s.id && c.kind !== "render").map((c) => c.status));
          const color = plan.style.palette[i % plan.style.palette.length];
          return (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => onSelect(i)}
                aria-current={current === i ? "true" : undefined}
                className={cn(
                  "h-full w-full rounded-xl border bg-background/50 p-3 text-left transition-colors hover:border-foreground/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  current === i && "border-foreground/30 bg-secondary/60",
                )}
                style={{ boxShadow: `inset 3px 0 0 ${color}` }}
              >
                <div className="flex items-center gap-2">
                  <span className="figure text-xs" style={{ color }}>
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{s.title || s.goal}</span>
                  {s.threeD && <Box className="h-3.5 w-3.5 text-violet" aria-label="3D scene" />}
                  {s.interactive && <MousePointerClick className="h-3.5 w-3.5 text-primary" aria-label="Has an interactive model" />}
                  {status && <CheckIcon status={status} />}
                </div>
                <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">{s.goal}</p>
                {s.equations[0] && (
                  <div className="mt-2 overflow-hidden text-[13px] text-foreground/90">
                    <Tex>{s.equations[s.equations.length - 1]}</Tex>
                  </div>
                )}
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
