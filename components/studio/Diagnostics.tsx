"use client";

import { AlertTriangle, Ban, Hammer, PenLine, Timer } from "lucide-react";
import type { Diagnostic } from "@/lib/lesson";
import { cn } from "@/lib/utils";

const ICON: Record<string, typeof Hammer> = {
  crashed: AlertTriangle,
  "too heavy": Timer,
  "failed at full render": Timer,
  repaired: Hammer,
  rewritten: PenLine,
  "gave up": Ban,
};

const TONE: Record<string, string> = {
  crashed: "text-destructive",
  "too heavy": "text-warning",
  "failed at full render": "text-warning",
  "gave up": "text-destructive",
};

/**
 * The render's repair ladder as it happened: what each scene hit and what was
 * done about it. Collapsed by default; the details are for the curious and
 * for debugging, the summary line is for everyone.
 */
export function Diagnostics({ items, open = false, title = "What happened" }: { items: Diagnostic[]; open?: boolean; title?: string }) {
  if (!items.length) return null;
  const scenes = new Set(items.map((d) => d.scene)).size;
  return (
    <details className="rounded-xl border bg-card/40 px-3.5 py-2.5 text-sm" open={open}>
      <summary className="cursor-pointer list-none text-xs text-muted-foreground hover:text-foreground">
        {title} · {items.length} step{items.length > 1 ? "s" : ""} across {scenes} scene{scenes > 1 ? "s" : ""}
      </summary>
      <ol className="mt-2 space-y-2">
        {items.map((d, i) => {
          const Icon = ICON[d.step] ?? AlertTriangle;
          return (
            <li key={i} className="flex gap-2">
              <Icon className={cn("mt-0.5 h-3.5 w-3.5 shrink-0", TONE[d.step] ?? "text-muted-foreground")} aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="text-xs">
                  <span className="font-medium">{d.scene}</span> <span className="text-muted-foreground">· {d.step}</span>
                </p>
                <p className="mt-0.5 whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-muted-foreground">{d.detail}</p>
              </div>
            </li>
          );
        })}
      </ol>
    </details>
  );
}
