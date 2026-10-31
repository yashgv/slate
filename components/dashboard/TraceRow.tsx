"use client";

import Link from "next/link";
import { Tex } from "@/components/math/Tex";
import { relativeTime } from "@/lib/client";
import { cn } from "@/lib/utils";

export type TraceSummary = {
  id: string; updatedAt: string; headline: string; status: string; objective: { id: string; title: string } | null;
  misconception: string | null; practised: boolean; solved: boolean; shared: boolean;
};

const STATUS_LABEL: Record<string, [string, string]> = {
  error: ["found the break", "text-rose border-rose/30"],
  correct: ["all correct", "text-success border-success/30"],
  incomplete: ["unfinished", "text-warning border-warning/30"],
  "no-attempt": ["method shown", "text-primary border-primary/30"],
  "needs-clarification": ["needs an answer", "text-warning border-warning/30"],
  unsupported: ["not checkable", "text-muted-foreground border-border"],
};

export function TraceRow({ t }: { t: TraceSummary }) {
  const [label, cls] = STATUS_LABEL[t.status] ?? [t.status, ""];
  return (
    <li>
      <Link href={"/trace/" + t.id} className="block rounded-2xl border border-border bg-card/50 p-4 transition-colors hover:border-border hover:bg-card">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 overflow-hidden"><Tex className="text-[15px]">{t.headline}</Tex></div>
          <span className={cn("shrink-0 rounded-full border px-2 py-0.5 text-[11px]", cls)}>{label}</span>
        </div>
        <p className="mt-2 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
          {t.objective && <span>{t.objective.title}</span>}
          {t.misconception && <span className="text-rose/90">{t.misconception}</span>}
          {t.solved ? <span className="text-success">practice solved</span> : t.practised ? <span>practice tried</span> : null}
          <span className="ml-auto">{relativeTime(t.updatedAt)}</span>
        </p>
      </Link>
    </li>
  );
}

