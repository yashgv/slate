"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowRight, Check, FlaskConical, History, X } from "lucide-react";
import { Composer } from "@/components/create/Composer";
import { LessonCard } from "@/components/dashboard/LessonCard";
import { api, relativeTime, useLessons } from "@/lib/client";
import { DOMAINS } from "@/lib/domains";
import { LABS } from "@/lib/labs";
import type { Attempt, ViewRow } from "@/lib/library";
import type { Recommendation } from "@/lib/trace/skills";
import { cn } from "@/lib/utils";

/**
 * Explore: the front door. One large input that reads any request (Composer +
 * Reading), then what to pick up again. Sections appear only when they have
 * something real in them; a new learner sees the input and the labs.
 */
export function Overview() {
  const params = useSearchParams();
  const { lessons } = useLessons(12);
  const [recent, setRecent] = React.useState<ViewRow[]>([]);
  const [practice, setPractice] = React.useState<Attempt[]>([]);
  const [recs, setRecs] = React.useState<Recommendation[]>([]);
  const [dismissed, setDismissed] = React.useState<string[]>([]);

  React.useEffect(() => {
    api<{ recent: ViewRow[] }>("/api/library").then((r) => setRecent(r.recent)).catch(() => undefined);
    api<{ recent: Attempt[] }>("/api/practice").then((r) => setPractice(r.recent.filter((a) => a.independent))).catch(() => undefined);
    api<{ recommendations: Recommendation[] }>("/api/progress").then((r) => setRecs(r.recommendations)).catch(() => undefined);
    try {
      setDismissed(JSON.parse(localStorage.getItem("slate:dismissed") ?? "[]"));
    } catch {
      /* private mode */
    }
  }, []);

  const dismiss = (key: string) => {
    const next = [...dismissed, key];
    setDismissed(next);
    try {
      localStorage.setItem("slate:dismissed", JSON.stringify(next));
    } catch {
      /* private mode */
    }
  };
  const shownRecs = recs.filter((r) => !dismissed.includes(r.skill + ":" + r.action)).slice(0, 3);
  const continuing = recent.filter((v) => v.type === "lesson").slice(0, 4);

  return (
    <main id="main" className="mx-auto w-full max-w-6xl space-y-12 px-4 pb-20 pt-8 sm:px-8 lg:pt-12">
      <section id="new" aria-labelledby="explore-h" className="scroll-mt-20">
        <h1 id="explore-h" className="t-display max-w-2xl">What do you want to understand?</h1>
        <div className="mt-6 max-w-3xl">
          <Composer heading={false} initialPrompt={params.get("q") ?? ""} />
        </div>
      </section>

      {continuing.length > 0 && (
        <section aria-labelledby="continue-h">
          <SectionHead id="continue-h" icon={History} title="Continue learning" />
          <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {continuing.map((v) => (
              <li key={v.id}>
                <Link href={v.token ? "/l/" + v.token : "/lesson/" + v.id} className="block rounded-xl bg-card p-4 elev-1 transition-colors hover:bg-accent">
                  <p className="line-clamp-2 text-sm font-medium">{v.title || "Untitled lesson"}</p>
                  <p className="mt-2 text-xs text-muted-foreground">Opened {relativeTime(v.viewedAt)}</p>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {shownRecs.length > 0 && (
        <section aria-labelledby="next-h">
          <SectionHead id="next-h" title="Worth doing next" note="From your own recorded work only. Dismiss anything that isn't useful." />
          <ul className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
            {shownRecs.map((r) => (
              <li key={r.skill + r.action} className="relative rounded-xl bg-card p-4 elev-1">
                <button type="button" onClick={() => dismiss(r.skill + ":" + r.action)} className="absolute right-3 top-3 rounded p-1 text-muted-foreground hover:text-foreground" aria-label={"Dismiss: " + r.title}>
                  <X className="h-3.5 w-3.5" />
                </button>
                <p className="pr-6 text-sm font-medium">{r.title}</p>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{r.why}</p>
                <Link href={r.traceId ? "/trace/" + r.traceId + "#practice-h" : "/app/progress#" + r.skill} className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-primary underline decoration-brand decoration-2 underline-offset-4 hover:decoration-current">
                  {r.traceId ? "Practise" : "See the skill"} <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="labs-h">
        <SectionHead id="labs-h" icon={FlaskConical} title="Experiments to try" note="Change the variables and watch the idea respond. Instant: nothing is rendered or sent." link={{ href: "/app/lab", label: "All labs" }} />
        <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {LABS.slice(0, 8).map((l) => (
            <li key={l.id}>
              <Link href={"/app/lab/" + l.id} className="flex h-full flex-col rounded-xl bg-card p-4 elev-1 transition-colors hover:bg-accent">
                <span className="t-meta">{DOMAINS[l.domain].name}</span>
                <span className="t-h3 mt-1.5">{l.title}</span>
                <span className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">{l.question}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {lessons && lessons.length > 0 && (
        <section aria-labelledby="lessons-h">
          <SectionHead id="lessons-h" title="Your lessons" link={{ href: "/app/studio", label: "Motion Studio" }} />
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {lessons.slice(0, 3).map((l) => (
              <LessonCard key={l.id} lesson={l} />
            ))}
          </div>
        </section>
      )}

      {practice.length > 0 && (
        <section aria-labelledby="practice-h">
          <SectionHead id="practice-h" title="Recent independent practice" note="First tries without hints: what progress is measured from." link={{ href: "/app/practice", label: "Practice" }} />
          <ul className="mt-4 divide-y rounded-xl bg-card elev-1">
            {practice.slice(0, 5).map((a) => (
              <li key={a.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <span className={cn("grid h-5 w-5 place-items-center rounded-full", a.correct ? "bg-success/15 text-success" : "bg-destructive/10 text-destructive")} aria-label={a.correct ? "correct" : "not yet"}>
                  {a.correct ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}
                </span>
                <span className="min-w-0 flex-1 truncate">{a.concept || "Practice"}</span>
                <span className="text-xs text-muted-foreground">{a.kind} · {relativeTime(a.at)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}

function SectionHead({ id, title, note, icon: Icon, link }: { id: string; title: string; note?: string; icon?: React.ComponentType<{ className?: string }>; link?: { href: string; label: string } }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-2">
      <div>
        <h2 id={id} className="t-h2 flex items-center gap-2">
          {Icon && <Icon className="h-4 w-4 text-primary" />} {title}
        </h2>
        {note && <p className="mt-1 text-sm text-muted-foreground">{note}</p>}
      </div>
      {link && (
        <Link href={link.href} className="text-sm font-medium text-primary underline decoration-brand decoration-2 underline-offset-4 hover:decoration-current">
          {link.label}
        </Link>
      )}
    </div>
  );
}
