"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Check, CheckCircle2, CircleDot, Eye, ScanSearch, X } from "lucide-react";
import { PageHeader } from "@/components/dashboard/Shell";
import { api, relativeTime } from "@/lib/client";
import { DOMAINS, type DomainId } from "@/lib/domains";
import { LABS } from "@/lib/labs";
import type { Attempt } from "@/lib/library";
import { STATE_LABEL, type ConceptProgress } from "@/lib/progress";
import { cn } from "@/lib/utils";

const ICON = { practising: CircleDot, "solved-once": CheckCircle2, secure: CheckCircle2 } as const;
const TONE = { practising: "text-warning", "solved-once": "text-primary", secure: "text-success" } as const;

/**
 * Practice: what you can do on your own, and where to practise next. Every
 * question here is checked by computation (Trace's engine or a lab's own
 * simulation), and only first tries without hints count as independent.
 */
export default function PracticePage() {
  const [data, setData] = React.useState<{ concepts: ConceptProgress[]; recent: Attempt[] } | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    api<{ concepts: ConceptProgress[]; recent: Attempt[] }>("/api/practice").then(setData).catch((e) => setError(e.message));
  }, []);
  const labsByConcept = new Map(LABS.map((l) => [l.concept, l]));

  return (
    <main id="main" className="mx-auto w-full max-w-5xl space-y-10 px-4 pb-20 pt-8 sm:px-8 lg:pt-12">
      <PageHeader
        title="Practice"
        description="Questions whose answers are computed, not guessed. Progress moves only on a first try with no hints: recognising an explanation is not the same as doing it."
      />

      <section aria-labelledby="start-h">
        <h2 id="start-h" className="t-h2">Practise now</h2>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <li>
            <Link href="/app/trace" className="flex h-full flex-col rounded-xl bg-card p-4 elev-1 transition-shadow hover:elev-2">
              <span className="flex items-center gap-2 text-sm font-medium"><ScanSearch className="h-4 w-4 text-primary" /> Step-by-step problems</span>
              <span className="mt-1 text-sm leading-relaxed text-muted-foreground">Check a solution in Trace; every diagnosis comes with a new problem on the same skill, checked on submit.</span>
            </Link>
          </li>
          {LABS.filter((l) => ["descent", "sort", "search"].includes(l.spec.kind) || l.spec.tangent || l.id === "projectile").slice(0, 5).map((l) => (
            <li key={l.id}>
              <Link href={"/app/lab/" + l.id} className="flex h-full flex-col rounded-xl bg-card p-4 elev-1 transition-shadow hover:elev-2">
                <span className="flex items-center gap-2 text-sm font-medium"><Eye className="h-4 w-4 text-primary" /> Predict: {l.title}</span>
                <span className="mt-1 text-sm leading-relaxed text-muted-foreground">Say what will happen, then run it. {DOMAINS[l.domain].name}.</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="concepts-h">
        <h2 id="concepts-h" className="t-h2">Where you are</h2>
        {error && <p className="mt-3 text-sm text-destructive">{error}</p>}
        {!data && !error && <div className="mt-4 h-24 shimmer rounded-xl bg-card elev-1" aria-busy="true" />}
        {data && data.concepts.length === 0 && (
          <p className="mt-3 rounded-xl border border-dashed p-6 text-sm text-muted-foreground">
            Nothing yet. Answer a prediction in a lab or a practice problem in Trace, and the concept appears here with the attempts it rests on.
          </p>
        )}
        {data && data.concepts.length > 0 && (
          <ul className="mt-4 space-y-3">
            {data.concepts.map((c) => {
              const Icon = ICON[c.state];
              const lab = labsByConcept.get(c.concept);
              return (
                <li key={c.domain + c.concept} className="rounded-xl bg-card p-4 elev-1">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="t-meta">{DOMAINS[c.domain as DomainId]?.name ?? c.domain}</p>
                      <p className="mt-1 font-medium">{c.concept}</p>
                    </div>
                    <span className={cn("inline-flex items-center gap-1.5 text-sm font-medium", TONE[c.state])}>
                      <Icon className="h-4 w-4" /> {STATE_LABEL[c.state]}
                    </span>
                  </div>
                  <p className="mt-2 text-sm text-muted-foreground">
                    {c.attempts} attempt{c.attempts === 1 ? "" : "s"}, {c.independentCorrect} right on the first try without help, across {c.items} different question{c.items === 1 ? "" : "s"}.
                    {c.state !== "secure" && " Solving a different question on your own moves this up."}
                  </p>
                  <details className="mt-2 text-sm">
                    <summary className="cursor-pointer text-xs text-muted-foreground">The evidence</summary>
                    <ul className="mt-2 space-y-1">
                      {c.evidence.map((e) => (
                        <li key={e.id} className="flex items-center gap-2 text-xs">
                          {e.correct ? <Check className="h-3 w-3 text-success" /> : <X className="h-3 w-3 text-destructive" />}
                          <span>{e.kind}</span>
                          <span className="text-muted-foreground">{e.independent ? "on your own" : "with help or a retry"}</span>
                          <span className="ml-auto text-muted-foreground">{relativeTime(e.at)}</span>
                        </li>
                      ))}
                    </ul>
                  </details>
                  {lab && (
                    <Link href={"/app/lab/" + lab.id} className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-primary underline decoration-brand decoration-2 underline-offset-4 hover:decoration-current">
                      Practise in the lab <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}
