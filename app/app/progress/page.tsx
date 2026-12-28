"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Circle, CircleDot, RotateCcw } from "lucide-react";
import { PageHeader } from "@/components/dashboard/Shell";
import { Button } from "@/components/ui/button";
import { api, relativeTime } from "@/lib/client";
import type { Recommendation, SkillState } from "@/lib/trace/skills";
import { cn } from "@/lib/utils";

const STATUS: Record<SkillState["status"], { label: string; icon: React.ComponentType<{ className?: string }>; cls: string; note: string }> = {
  "not-assessed": { label: "Not yet assessed", icon: Circle, cls: "text-muted-foreground", note: "Nothing done on your own here yet." },
  practising: { label: "Practising", icon: CircleDot, cls: "text-warning", note: "Your latest attempt wasn't right yet." },
  once: { label: "Solved once", icon: CheckCircle2, cls: "text-primary", note: "One problem solved on your own. One more makes it solid." },
  demonstrated: { label: "Solved on different problems", icon: CheckCircle2, cls: "text-success", note: "Solved two or more different problems, latest correctly." },
};

/** Skills from recorded independent work only. No score, no streak. */
export default function ProgressPage() {
  const [data, setData] = React.useState<{ skills: SkillState[]; recommendations: Recommendation[]; records: number } | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    api<{ skills: SkillState[]; recommendations: Recommendation[]; records: number }>("/api/progress").then(setData).catch((e) => setError(e.message));
  }, []);
  const titles = Object.fromEntries((data?.skills ?? []).map((s) => [s.skill, s.title]));
  const areas = [
    { id: "algebra", title: "Algebra", skills: ["substitution", "simplify", "expand-product", "expand-square", "factor-quadratic"] },
    { id: "calculus", title: "Calculus", skills: ["power-rule", "derivative", "product-rule", "chain-rule"] },
  ];

  return (
    <main id="main" className="mx-auto w-full max-w-5xl px-4 pb-20 pt-8 sm:px-8 lg:pt-12">
      <PageHeader
        title="My Learning"
        description={data ? data.records + " piece" + (data.records === 1 ? "" : "s") + " of your own working recorded. Progress counts what you solved yourself, nothing else." : "What you've shown you can do"}
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href="/app/practice">Labs and lesson questions <ArrowRight className="h-3.5 w-3.5" /></Link>
          </Button>
        }
      />
      {error && <p className="mt-8 text-sm text-muted-foreground">Couldn't load your progress: {error}</p>}
      {!data && !error && <div className="mt-8 space-y-3" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="shimmer h-16 rounded-xl border bg-card/40" />)}</div>}

      {data && data.records === 0 && (
        <div className="mt-10 rounded-2xl border border-dashed border-border p-8 text-center">
          <p className="font-display text-xl">Nothing recorded yet.</p>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">Check a piece of your working, then solve the practice problem that follows. That's what shows up here.</p>
          <Button asChild variant="brand" className="mt-5"><Link href="/app">Check my working</Link></Button>
        </div>
      )}

      {data && data.records > 0 && (
        <div className="mt-8 space-y-10">
          {data.recommendations.length > 0 && (
            <section aria-labelledby="rec-h" className="rounded-2xl border border-primary/25 bg-primary/[0.04] p-5">
              <h2 id="rec-h" className="text-sm font-medium">Suggested next</h2>
              <ul className="mt-3 space-y-3">
                {data.recommendations.map((r) => (
                  <li key={r.skill + r.action} className="flex flex-wrap items-start gap-3 text-sm">
                    <RotateCcw className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                    <span className="min-w-0 flex-1"><span className="font-medium">{r.title}.</span> <span className="text-muted-foreground">{r.why}</span></span>
                    {r.traceId && <Link href={"/trace/" + r.traceId + "#practice-h"} className="inline-flex items-center gap-1 text-primary underline decoration-brand decoration-2 underline-offset-4 hover:decoration-current">Practise <ArrowRight className="h-3.5 w-3.5" /></Link>}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {areas.map((area) => (
            <section key={area.id} aria-labelledby={area.id + "-h"}>
              <h2 id={area.id + "-h"} className="font-display text-2xl tracking-tight">{area.title}</h2>
              <ul className="mt-4 divide-y divide-white/[0.06] rounded-2xl border border-border bg-card/40">
                {area.skills.map((id) => {
                  const s = data.skills.find((x) => x.skill === id)!;
                  const st = STATUS[s.status];
                  const due = s.reviewAfter && Date.parse(s.reviewAfter) <= Date.now() && s.status !== "not-assessed";
                  return (
                    <li key={id} id={id} className="grid gap-2 p-4 sm:grid-cols-[minmax(0,1fr)_14rem] sm:items-center">
                      <div className="min-w-0">
                        <p className="font-medium">{s.title}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {s.prerequisites.length ? "Builds on " + s.prerequisites.map((p) => titles[p]?.toLowerCase()).join(" and ") + ". " : ""}
                          {s.attempts ? s.attempts + " attempt" + (s.attempts === 1 ? "" : "s") + ", " + s.solved + " different problem" + (s.solved === 1 ? "" : "s") + " solved" + (s.lastAt ? ", last " + relativeTime(s.lastAt) : "") + "." : ""}
                        </p>
                        {s.lastMistake && <p className="mt-1 text-xs text-rose/90">Last time: {s.lastMistake.title.toLowerCase()}</p>}
                      </div>
                      <div className="sm:text-right">
                        <p className={cn("inline-flex items-center gap-1.5 text-sm", st.cls)}><st.icon className="h-4 w-4" aria-hidden="true" /> {st.label}</p>
                        <p className="text-xs text-muted-foreground">{due ? "Worth revisiting" : st.note}</p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </main>
  );
}
