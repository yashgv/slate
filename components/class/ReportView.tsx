"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Eye, EyeOff, Trash2 } from "lucide-react";
import { BeforeAfter, GroupRows } from "@/components/class/Board";
import { Tex } from "@/components/math/Tex";
import { Button } from "@/components/ui/button";
import type { Outcome } from "@/lib/class/model";
import type { Report } from "@/lib/class/store";
import { api } from "@/lib/client";
import { cn } from "@/lib/utils";

/** After the lesson, for the teacher only. Nicknames start hidden: this may be open on a projector. */
export function ReportView({ id }: { id: string }) {
  const router = useRouter();
  const [r, setR] = React.useState<Report | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [names, setNames] = React.useState(false);
  React.useEffect(() => {
    api<Report>("/api/warmups/" + id + "?report=1").then(setR).catch((e) => setError(e.message));
  }, [id]);

  const back = <Button asChild variant="ghost" size="sm" className="-ml-3"><Link href="/app/teach"><ArrowLeft className="h-4 w-4" /> Classroom</Link></Button>;
  if (!r) return <main id="main" className="mx-auto max-w-4xl px-4 py-8 sm:px-8">{back}<p className="mt-6 text-muted-foreground" role="status">{error ?? "Opening the report…"}</p></main>;
  const s = r.warmup.summary;
  // Whoever needs a word first: still wrong at the end, then not sure, then the rest.
  const last = (x: Report["students"][number]) => (x.second ?? x.first)?.outcome.kind;
  const students = [...r.students].sort((a, b) => Number(last(a) === "correct") - Number(last(b) === "correct"));
  return (
    <main id="main" className="mx-auto max-w-4xl space-y-10 px-4 py-8 sm:px-8">
      <div>
        {back}
        <h1 className="t-h1 mt-3">{r.className}</h1>
        <p className="mt-1 text-muted-foreground">{new Date(r.warmup.createdAt).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}, {s.students} {s.students === 1 ? "student" : "students"}</p>
        <div className="mt-5 overflow-x-auto text-2xl scroll-thin"><Tex>{r.latex}</Tex></div>
      </div>
      {s.first.length === 0 ? <p className="text-muted-foreground">Nobody answered this one.</p> : (
        <>
          <BeforeAfter first={s.first} second={s.second} still />
          <section aria-labelledby="first-h"><h2 id="first-h" className="t-h2">First try</h2><GroupRows groups={s.first} still /></section>
          {s.second.length > 0 && <section aria-labelledby="second-h"><h2 id="second-h" className="t-h2">Second try: <Tex>{r.retryLatex}</Tex></h2><GroupRows groups={s.second} still /></section>}
        </>
      )}
      <section aria-labelledby="students-h">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="students-h" className="t-h2">Student by student</h2>
          {students.length > 0 && <Button variant="outline" size="sm" onClick={() => setNames(!names)}>{names ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />} {names ? "Hide" : "Show"} nicknames and answers</Button>}
        </div>
        {!students.length ? <p className="mt-2 text-muted-foreground">{s.students ? "Nicknames and answers are deleted after " + r.keepDays + " days. The class's counts stay." : "Nobody joined."}</p>
          : !names ? <p className="mt-2 text-muted-foreground">Hidden in case this is on the big screen. Nicknames and answers are deleted after {r.keepDays} days.</p> : (
            <div className="mt-4 overflow-x-auto scroll-thin">
              <table className="w-full min-w-[34rem] text-left text-sm">
                <thead className="text-muted-foreground"><tr><th className="py-2 pr-4 font-medium">Nickname</th><th className="py-2 pr-4 font-medium">First try</th><th className="py-2 font-medium">Second try</th></tr></thead>
                <tbody className="divide-y">
                  {students.map((x, i) => <tr key={i} className="align-top"><th scope="row" className="py-3 pr-4 font-medium">{x.nickname}</th><td className="py-3 pr-4"><Cell a={x.first} /></td><td className="py-3"><Cell a={x.second} /></td></tr>)}
                </tbody>
              </table>
            </div>
          )}
      </section>
      <div className="border-t pt-6">
        <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={async () => {
          if (!window.confirm("Delete this warm-up and its results? This can't be undone.")) return;
          try {
            await api("/api/warmups/" + id, { method: "DELETE" });
            router.push("/app/teach");
          } catch (e: any) {
            setError(e.message);
          }
        }}><Trash2 className="h-4 w-4" /> Delete this warm-up</Button>
        {error && <p className="mt-2 text-sm text-destructive" role="alert">{error}</p>}
      </div>
    </main>
  );
}

function Cell({ a }: { a: { attempt: string; outcome: Outcome } | null }) {
  if (!a) return <span className="text-muted-foreground">No answer</span>;
  return (
    <>
      <span className={cn("font-medium", a.outcome.kind === "correct" ? "text-success" : a.outcome.kind === "mistake" || a.outcome.kind === "other" ? "text-rose" : "text-muted-foreground")}>{a.outcome.title}</span>
      {a.attempt && <code className="mt-1 block whitespace-pre-wrap font-mono text-sm text-muted-foreground">{a.attempt}</code>}
    </>
  );
}
