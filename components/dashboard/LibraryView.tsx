"use client";

import * as React from "react";
import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { LessonCard } from "@/components/dashboard/LessonCard";
import { TraceRow, type TraceSummary } from "@/components/dashboard/TraceRow";
import { PageHeader } from "@/components/dashboard/Shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { api, useLessons } from "@/lib/client";
import { BUSY } from "@/lib/lesson";

type Kind = "traces" | "lessons";

/**
 * Motion Studio's library: lessons (videos and storyboards) and traces,
 * searchable, for every browser linked to the account.
 */
export function LibraryView({ defaultKind = "lessons" }: { defaultKind?: Kind }) {
  const { lessons, error } = useLessons(500);
  const [traces, setTraces] = React.useState<TraceSummary[] | null>(null);
  const [kind, setKind] = React.useState<Kind>(defaultKind);
  const [query, setQuery] = React.useState("");
  React.useEffect(() => {
    api<{ traces: TraceSummary[] }>("/api/traces").then((r) => setTraces(r.traces)).catch(() => setTraces([]));
  }, []);
  const q = query.trim().toLowerCase();
  const shownTraces = (traces ?? []).filter((t) => !q || (t.headline + " " + (t.objective?.title ?? "") + " " + (t.misconception ?? "")).toLowerCase().includes(q));
  const shownLessons = (lessons ?? []).filter((l) => !q || (l.title + " " + l.prompt).toLowerCase().includes(q));
  const busy = (lessons ?? []).filter((l) => BUSY.includes(l.status)).length;

  return (
    <main id="main" className="mx-auto w-full max-w-6xl px-4 pb-20 pt-8 sm:px-8 lg:pt-12">
      <PageHeader
        title="Motion Studio"
        description="Your animated lessons: edit a storyboard scene by scene, render a fast preview or the final video, and share it. Private until you share."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline"><Link href="/app/lab">Start from a lab</Link></Button>
            <Button asChild variant="brand"><Link href="/app#new"><Plus className="h-4 w-4" /> New lesson</Link></Button>
          </div>
        }
      />
      <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
        <Segmented
          label="Show" value={kind} onChange={setKind} className="sm:w-80"
          options={[
            { value: "lessons", label: "Lessons" + (lessons ? " " + lessons.length : "") + (busy ? " · " + busy + " working" : "") },
            { value: "traces", label: "Traces" + (traces ? " " + traces.length : "") },
          ]}
        />
        <div className="relative sm:ml-auto sm:w-80">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" aria-label="Search your work" className="h-10 pl-9" />
        </div>
      </div>

      {kind === "traces" && (
        <>
          {!traces && <div className="mt-6 grid grid-cols-1 gap-3 md:grid-cols-2" aria-busy="true">{[0, 1, 2, 3].map((i) => <div key={i} className="shimmer h-20 rounded-2xl border bg-card/40" />)}</div>}
          {traces && shownTraces.length === 0 && (
            <Empty title={traces.length ? "Nothing matches." : "No traces yet."} body={traces.length ? "Try another search." : "Check a piece of working and it is saved here."} />
          )}
          {shownTraces.length > 0 && <ul className="mt-6 grid grid-cols-1 gap-3 md:grid-cols-2">{shownTraces.map((t) => <TraceRow key={t.id} t={t} />)}</ul>}
        </>
      )}
      {kind === "lessons" && (
        <>
          {error && <p className="mt-6 text-sm text-muted-foreground">Couldn't load your lessons: {error}</p>}
          {!lessons && !error && <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="shimmer aspect-[4/3] rounded-2xl border bg-card/40" />)}</div>}
          {lessons && shownLessons.length === 0 && (
            <Empty title={lessons.length ? "Nothing matches." : "No lessons yet."} body={lessons.length ? "Try another search." : "Turn a topic or a trace into an animated lesson and it appears here."} />
          )}
          {shownLessons.length > 0 && <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">{shownLessons.map((l) => <LessonCard key={l.id} lesson={l} />)}</div>}
        </>
      )}
    </main>
  );
}

function Empty({ title, body }: { title: string; body: string }) {
  return (
    <div className="mt-8 rounded-2xl border border-dashed border-border p-10 text-center">
      <p className="t-h2">{title}</p>
      <p className="mt-2 text-sm text-muted-foreground">{body}</p>
    </div>
  );
}
