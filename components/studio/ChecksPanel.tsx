"use client";

import * as React from "react";
import { ScanEye } from "lucide-react";
import { Tex } from "@/components/math/Tex";
import { summarize, type CheckStatus, type MathCheck } from "@/lib/math/checks";
import type { Plan, ReviewResult } from "@/lib/schema";
import { cn } from "@/lib/utils";
import { CheckIcon, STATUS_META } from "./CheckBadge";

const KIND_LABEL: Record<MathCheck["kind"], string> = {
  notation: "Notation",
  algebra: "Algebra",
  derivation: "Derivation",
  domain: "Domain",
  interactive: "Interactive",
  correspondence: "Video matches lesson",
  render: "Render",
  structure: "Structure",
};

function CheckRow({ c }: { c: MathCheck }) {
  return (
    <li className="flex gap-2 py-2">
      <CheckIcon status={c.status} className="mt-0.5" />
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="text-xs">
          <span className="font-medium">{c.title}</span>
          <span className="text-muted-foreground"> · {KIND_LABEL[c.kind]}</span>
        </p>
        {c.latex && (
          <div className="text-[13px]">
            <Tex>{c.latex}</Tex>
          </div>
        )}
        {c.detail && <p className="text-[11px] leading-relaxed text-muted-foreground">{c.detail}</p>}
      </div>
    </li>
  );
}

/**
 * Math Checks, as they are. The legend says what each state means, and the
 * words never claim more than the method: numerical agreement is not proof.
 */
export function ChecksPanel({
  checks,
  plan,
  review,
  focusScene,
}: {
  checks: MathCheck[];
  plan: Plan;
  review: ReviewResult | null;
  focusScene: number | null;
}) {
  const [filter, setFilter] = React.useState<CheckStatus | "all">("all");
  const counts = summarize(checks);
  const shown = checks.filter((c) => filter === "all" || c.status === filter);
  const groups = [
    { id: null as number | null, title: "Whole lesson" },
    ...plan.scenes.map((s, i) => ({ id: s.id as number | null, title: "Scene " + (i + 1) + " · " + (s.title || s.goal) })),
  ]
    .map((g) => ({ ...g, items: shown.filter((c) => c.sceneId === g.id) }))
    .filter((g) => g.items.length);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="Filter checks">
        {(["passed", "warning", "failed", "unchecked"] as const).map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={filter === s}
            onClick={() => setFilter(filter === s ? "all" : s)}
            className={cn(
              "rounded-lg border px-2 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              filter === s ? "border-foreground/30 bg-secondary" : "hover:border-foreground/20",
            )}
          >
            <span className={cn("figure block text-lg leading-none", STATUS_META[s].tone)}>{counts[s]}</span>
            <span className="mt-1 block text-[10px] text-muted-foreground">{STATUS_META[s].label}</span>
          </button>
        ))}
      </div>

      <p className="text-[11px] leading-relaxed text-muted-foreground">
        Equations are tested numerically: both sides evaluated at random points, limits and integrals computed. A pass means
        they agree, which is strong evidence, not a formal proof. &ldquo;Not checked&rdquo; means the checker could not test it.
      </p>

      {groups.length === 0 && <p className="text-sm text-muted-foreground">No checks{filter !== "all" ? " in this group" : ""}.</p>}

      {groups.map((g) => (
        <section key={String(g.id)} aria-label={g.title}>
          <h3
            className={cn(
              "sticky top-0 z-10 -mx-1 bg-card/95 px-1 py-1 text-[11px] font-medium uppercase tracking-[0.06em] backdrop-blur",
              g.id === focusScene ? "text-primary" : "text-muted-foreground",
            )}
          >
            {g.title}
          </h3>
          <ul className="divide-y divide-border/50">
            {g.items.map((c) => (
              <CheckRow key={c.id} c={c} />
            ))}
          </ul>
        </section>
      ))}

      {review && review.scenes.length > 0 && (
        <section aria-label="Visual review" className="rounded-xl border bg-background/40 p-3">
          <h3 className="flex items-center gap-1.5 text-xs font-medium">
            <ScanEye className="h-3.5 w-3.5" /> Visual review
          </h3>
          <p className="mb-2 mt-0.5 truncate text-[11px] text-muted-foreground" title={review.model ?? undefined}>
            {review.model ? "Layout audit and " + review.model : "Layout audit only (no vision model answered)"}
          </p>
          <ul className="space-y-1.5 text-[11px]">
            {review.scenes.map((s) => (
              <li key={s.scene} className="flex items-center gap-2">
                <span className="font-mono">{s.scene}</span>
                {s.score != null && (
                  <span className="figure text-muted-foreground">
                    {s.score}
                    {s.scoreAfter != null && s.scoreAfter !== s.score ? "→" + s.scoreAfter : ""}/10
                  </span>
                )}
                <span className="ml-auto text-muted-foreground">
                  {s.outcome === "polished" ? "polished" : s.outcome === "kept" ? "kept original" : s.fix ? "had issues" : "clean"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
