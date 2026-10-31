"use client";

import { MousePointerClick } from "lucide-react";
import type { Plan, Scene } from "@/lib/schema";
import { cn } from "@/lib/utils";
import { InteractiveCanvas } from "./InteractiveCanvas";

/**
 * The live model for the current scene, or a pointer to the scenes that have
 * one. Only scenes with a validated model are offered: a video is never
 * labelled interactive.
 */
export function ExplorePanel({ plan, scene, onPick }: { plan: Plan; scene: Scene; onPick: (index: number) => void }) {
  const others = plan.scenes.map((s, i) => ({ s, i })).filter(({ s }) => s.interactive && s.id !== scene.id);

  return (
    <div className="space-y-4">
      {scene.interactive ? (
        <>
          {scene.interactive.prompt && (
            <p className="flex items-start gap-2 text-sm leading-relaxed">
              <MousePointerClick className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              {scene.interactive.prompt}
            </p>
          )}
          <InteractiveCanvas spec={scene.interactive} colors={plan.style.palette} background={plan.style.background} />
        </>
      ) : (
        <p className="text-sm leading-relaxed text-muted-foreground">
          This scene has no interactive model: its idea is not one you can turn a dial on, or no model passed its checks.
        </p>
      )}

      {others.length > 0 && (
        <div>
          <p className="mb-1.5 text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
            {scene.interactive ? "Also explorable" : "Explorable scenes"}
          </p>
          <ul className="space-y-1">
            {others.map(({ s, i }) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => onPick(i)}
                  className={cn(
                    "w-full rounded-lg border px-3 py-2 text-left text-xs transition-colors hover:border-foreground/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  )}
                >
                  <span className="figure text-muted-foreground">{i + 1}</span> <span className="font-medium">{s.title || s.goal}</span>
                  <span className="mt-0.5 block text-muted-foreground">
                    {s.interactive!.kind === "matrix" ? "Matrix on the plane" : s.interactive!.kind === "riemann" ? "Riemann sums" : "y = " + s.interactive!.expr}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
