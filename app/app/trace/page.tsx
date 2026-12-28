"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { PageHeader } from "@/components/dashboard/Shell";
import { TraceRow, type TraceSummary } from "@/components/dashboard/TraceRow";
import { TraceForm } from "@/components/trace/TraceForm";
import { api } from "@/lib/client";

/**
 * Trace: paste a problem and your working; the deterministic engine finds the
 * first step that breaks and shows the evidence. No model decides correctness.
 */
export default function TracePage() {
  return (
    <React.Suspense>
      <TraceHome />
    </React.Suspense>
  );
}

function TraceHome() {
  const params = useSearchParams();
  const [traces, setTraces] = React.useState<TraceSummary[] | null>(null);
  React.useEffect(() => {
    api<{ traces: TraceSummary[] }>("/api/traces").then((r) => setTraces(r.traces)).catch(() => setTraces([]));
  }, []);
  const problem = params.get("problem") ?? "";

  return (
    <main id="main" className="mx-auto w-full max-w-5xl space-y-10 px-4 pb-20 pt-8 sm:px-8 lg:pt-12">
      <PageHeader
        title="Trace"
        description="Show your working. Slate checks every step in order, finds the first one that breaks, and shows the evidence: exact where it can prove it, sampled where it can only test it, and says which."
      />
      <section className="rounded-2xl bg-card p-5 elev-2 sm:p-7" aria-label="Check my working">
        <TraceForm autoFocus initial={problem ? { problem, attempt: "" } : undefined} />
      </section>
      <section aria-labelledby="scope-h" className="grid gap-4 text-sm md:grid-cols-2">
        <div className="rounded-xl bg-card p-4 elev-1">
          <h2 id="scope-h" className="t-h3">Checked today</h2>
          <p className="mt-1.5 leading-relaxed text-muted-foreground">
            Expanding and factoring (exact), simplifying (exact for polynomials, sampled otherwise), fractions, linear equations and substituting values (exact arithmetic), and
            derivatives by the power, product and chain rules (symbolic, compared at many points).
          </p>
        </div>
        <div className="rounded-xl bg-card p-4 elev-1">
          <h3 className="t-h3">Not checked yet</h3>
          <p className="mt-1.5 leading-relaxed text-muted-foreground">
            Integration, quadratic and simultaneous equations, limits, proofs, linear algebra, and anything outside mathematics. Slate says so instead of guessing, and can
            explain the topic as a lesson instead.
          </p>
        </div>
      </section>
      {traces && traces.length > 0 && (
        <section aria-labelledby="recent-h">
          <h2 id="recent-h" className="t-h2">Your traces</h2>
          <ul className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            {traces.slice(0, 12).map((t) => (
              <TraceRow key={t.id} t={t} />
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
