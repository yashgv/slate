"use client";

import * as React from "react";
import Link from "next/link";
import { FlaskConical, Info, ScanSearch } from "lucide-react";
import { APPROACH_LABEL, classify, DOMAINS } from "@/lib/domains";
import { labById } from "@/lib/labs";

/**
 * How Slate reads the request, as the learner types: domain, concept, the
 * teaching approach it will lead with, and the instant paths that already
 * exist (a lab to play with now, Trace when there is working to check).
 * Deterministic (lib/domains.ts): no model call, nothing sent anywhere.
 */
export function Reading({ text }: { text: string }) {
  const deferred = React.useDeferredValue(text);
  const r = React.useMemo(() => (deferred.trim().length >= 4 ? classify(deferred) : null), [deferred]);
  if (!r) return null;
  const lab = r.lab ? labById(r.lab) : null;
  return (
    <div className="mt-3 space-y-2 rounded-xl border bg-secondary/50 px-3.5 py-3 text-sm" aria-live="polite">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="t-meta">Reading</span>
        <span className="rounded-full bg-card px-2 py-0.5 text-xs font-medium elev-1">{DOMAINS[r.domain].name}</span>
        {r.concept && <span className="rounded-full bg-card px-2 py-0.5 text-xs elev-1">{r.concept}</span>}
        <span className="text-xs text-muted-foreground">
          leads with: <span className="text-foreground">{APPROACH_LABEL[r.approach]}</span>
          {r.matched && <> · matched &ldquo;{r.matched}&rdquo;</>}
        </span>
      </p>
      {(lab || r.checkable) && (
        <div className="flex flex-wrap gap-2">
          {lab && (
            <Link href={"/app/lab/" + lab.id} className="inline-flex items-center gap-1.5 rounded-lg border bg-card px-2.5 py-1.5 text-xs font-medium hover:bg-accent">
              <FlaskConical className="h-3.5 w-3.5 text-primary" /> Try it now: {lab.title}
            </Link>
          )}
          {r.checkable && (
            <Link href={"/app/trace?problem=" + encodeURIComponent(text.slice(0, 300))} className="inline-flex items-center gap-1.5 rounded-lg border bg-card px-2.5 py-1.5 text-xs font-medium hover:bg-accent">
              <ScanSearch className="h-3.5 w-3.5 text-primary" /> Check my working on this
            </Link>
          )}
        </div>
      )}
      {r.scopeNote && (
        <p className="flex items-start gap-1.5 text-xs leading-relaxed text-muted-foreground">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {r.scopeNote}
        </p>
      )}
    </div>
  );
}
