"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Link2, Loader2, Pencil, Play, Plus, RefreshCw, Trash2 } from "lucide-react";
import { Dot } from "@/components/Dot";
import { ProblemTex } from "@/components/class/Board";
import { PageHeader } from "@/components/dashboard/Shell";
import { Tex } from "@/components/math/Tex";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { answered, checkProblem, correctIn, type Summary } from "@/lib/class/model";
import type { ClassHome, ClassRow } from "@/lib/class/store";
import { api, useSession } from "@/lib/client";
import { possibleMistakes } from "@/lib/trace/engine";
import { SKILL_IDS, type SkillId } from "@/lib/trace/problems";
import { SKILLS } from "@/lib/trace/skills";
import { cn } from "@/lib/utils";

const LAST = "slate-class";

/** A teacher's desk: today's warm-up first, everything else under it. */
export function TeachHome({ shared }: { shared: string }) {
  const [classes, setClasses] = React.useState<ClassRow[] | null>(null);
  const [current, setCurrent] = React.useState<string | null>(null);
  const [adding, setAdding] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const choose = (id: string | null) => {
    setCurrent(id);
    setAdding(false);
    try {
      if (id) localStorage.setItem(LAST, id);
    } catch { /* private window */ }
  };
  const load = React.useCallback(async (select?: string) => {
    try {
      const { classes: cs } = await api<{ classes: ClassRow[] }>("/api/classes");
      let last: string | null = null;
      try { last = localStorage.getItem(LAST); } catch { /* private window */ }
      setClasses(cs);
      setError(null);
      choose(cs.find((c) => c.id === (select ?? last))?.id ?? cs[0]?.id ?? null);
    } catch (e: any) {
      setError(e.message);
    }
  }, []);
  React.useEffect(() => void load(), [load]);

  if (!classes) return <main id="main" className="px-4 py-10 sm:px-8"><p className="text-muted-foreground" role="status">{error ?? "Opening your classes…"}</p>{error && <Button variant="outline" className="mt-4" onClick={() => void load()}>Try again</Button>}</main>;
  if (!classes.length) return <main id="main" className="mx-auto max-w-2xl px-4 py-10 sm:px-8"><Welcome onMade={(id) => void load(id)} /></main>;

  return (
    <main id="main" className="mx-auto max-w-5xl px-4 py-8 sm:px-8">
      <PageHeader title="Classroom" description="Know what your class is thinking before you start teaching." />
      <div className="mt-6 flex flex-wrap items-center gap-2" role="group" aria-label="Your classes">
        {classes.map((c) => (
          <button key={c.id} type="button" onClick={() => choose(c.id)} aria-pressed={!adding && c.id === current} className={cn("h-10 rounded-full px-5 text-[15px] font-bold transition-colors", !adding && c.id === current ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground hover:text-foreground")}>{c.name}</button>
        ))}
        <Button variant="ghost" size="sm" onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> Add a class</Button>
      </div>
      <div className="mt-6">
        {adding ? <div className="max-w-2xl rounded-2xl bg-card p-6 elev-1"><ClassForm onMade={(id) => void load(id)} onCancel={() => setAdding(false)} /></div>
          : current && <ClassDesk key={current} id={current} shared={shared} onChanged={() => void load()} />}
      </div>
    </main>
  );
}

function Welcome({ onMade }: { onMade: (id: string) => void }) {
  return (
    <>
      <h1 className="t-display">Set up your first class</h1>
      <p className="mt-2 text-lg text-muted-foreground">Then you&apos;ll have a warm-up ready to put on the board. Students join with a code: no accounts, no class list.</p>
      <div className="mt-8 rounded-2xl bg-card p-6 elev-1"><ClassForm onMade={onMade} /></div>
      <p className="mt-6 text-muted-foreground">Want to look first? <Link href="/demo" className="font-medium text-primary underline decoration-2 underline-offset-4 hover:decoration-current">Run one with a sample class</Link>.</p>
    </>
  );
}

function ClassForm({ onMade, onCancel }: { onMade: (id: string) => void; onCancel?: () => void }) {
  const [name, setName] = React.useState("");
  const [skill, setSkill] = React.useState<SkillId>("linear-equation");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  return (
    <form onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true);
      try {
        onMade((await api<{ class: ClassRow }>("/api/classes", { method: "POST", json: { name, skill } })).class.id);
      } catch (err: any) {
        setError(err.message);
        setBusy(false);
      }
    }}>
      <label htmlFor="class-name" className="font-medium">Class name</label>
      <Input id="class-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Year 9, set 2" autoComplete="off" className="mt-2 h-11 text-base" />
      <fieldset className="mt-6">
        <legend className="font-medium">What are you teaching now?</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {SKILL_IDS.map((s) => (
            <label key={s} className={cn("cursor-pointer rounded-full border px-4 py-2 text-sm transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring", skill === s ? "border-primary bg-primary font-bold text-primary-foreground" : "border-input hover:bg-accent")}>
              <input type="radio" name="skill" value={s} checked={skill === s} onChange={() => setSkill(s)} className="sr-only" /> {SKILLS[s].title}
            </label>
          ))}
        </div>
      </fieldset>
      {error && <p className="mt-4 text-sm text-destructive" role="alert">{error}</p>}
      <div className="mt-6 flex gap-3">
        <Button type="submit" variant="brand" size="lg" disabled={!name.trim() || busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" />} Create class</Button>
        {onCancel && <Button type="button" variant="ghost" size="lg" onClick={onCancel}>Cancel</Button>}
      </div>
    </form>
  );
}

function ClassDesk({ id, shared, onChanged }: { id: string; shared: string; onChanged: () => void }) {
  const [home, setHome] = React.useState<ClassHome | null>(null);
  const [swap, setSwap] = React.useState(0);
  const [error, setError] = React.useState<string | null>(null);
  const session = useSession();

  const load = React.useCallback(async (n: number) => {
    try {
      setHome(await api<ClassHome>("/api/classes/" + id + "?swap=" + n));
      setError(null);
    } catch (e: any) {
      setError(e.message);
    }
  }, [id]);
  React.useEffect(() => void load(swap), [load, swap]);

  if (!home) return <p className="text-muted-foreground" role="status">{error ?? "Opening the class…"}</p>;
  const patch = async (json: object) => {
    try {
      await api("/api/classes/" + id, { method: "PATCH", json });
      await load(swap);
    } catch (e: any) {
      setError(e.message);
    }
  };
  return (
    <div className="space-y-10">
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
      {home.live && (
        <div className="flex flex-wrap items-center gap-4 rounded-2xl bg-secondary px-5 py-4">
          <p className="min-w-0 flex-1"><span className="font-medium">A warm-up is running:</span> <ProblemTex problem={home.live.problem} /></p>
          <Button asChild variant="brand"><Link href={"/board/" + home.live.id}>Open the board</Link></Button>
        </div>
      )}
      <Today key={home.suggestion.problem} home={home} shared={shared} onSwap={() => setSwap(swap + 1)} />

      {home.recurring.length > 0 && (
        <section aria-labelledby="recurring">
          <h2 id="recurring" className="t-h2 flex items-center gap-2"><Dot shape="slip" className="h-4 w-4 text-rose" /> Mistakes that keep coming back</h2>
          <ul className="mt-3 divide-y">
            {home.recurring.map((r) => <li key={r.key} className="flex flex-wrap justify-between gap-x-4 py-3"><span>{r.title}</span><span className="text-muted-foreground">in {r.warmups} warm-ups, {r.students} answers</span></li>)}
          </ul>
        </section>
      )}

      <section aria-labelledby="history">
        <h2 id="history" className="t-h2">Past warm-ups</h2>
        {home.history.length === 0 ? <p className="mt-2 text-muted-foreground">Your first one will show up here, with what changed after the retry.</p> : (
          <ul className="mt-3 divide-y">
            {home.history.map((h) => (
              <li key={h.id}>
                <Link href={"/app/teach/report/" + h.id} className="grid items-center gap-x-6 gap-y-1 rounded-lg py-3 hover:bg-accent sm:grid-cols-[6rem_minmax(0,1fr)_auto]">
                  <span className="text-sm text-muted-foreground">{new Date(h.createdAt).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}</span>
                  <span className="min-w-0 truncate"><ProblemTex problem={h.problem} /></span>
                  <Score s={h.summary} />
                </Link>
              </li>
            ))}
          </ul>
        )}
        {home.history.length > 0 && session.loaded && !session.user && (
          <p className="mt-4 rounded-xl bg-secondary px-4 py-3 text-sm">Your classes are saved in this browser only. <Link href="/app/settings#account" className="font-medium text-primary underline decoration-2 underline-offset-4 hover:decoration-current">Create an account</Link> to open them at school and at home.</p>
        )}
      </section>

      <section aria-labelledby="class-settings" className="border-t pt-6">
        <h2 id="class-settings" className="sr-only">Class settings</h2>
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <label htmlFor="topic" className="text-muted-foreground">Current topic</label>
          <select id="topic" value={home.class.skill} onChange={(e) => void patch({ skill: e.target.value })} className="h-9 rounded-md border border-input bg-card px-3">
            {SKILL_IDS.map((s) => <option key={s} value={s}>{SKILLS[s].title}</option>)}
          </select>
          <Button
            variant="ghost" size="sm" className="ml-auto text-muted-foreground"
            onClick={async () => {
              if (!window.confirm("Delete “" + home.class.name + "” and all its warm-ups? This can't be undone.")) return;
              try {
                await api("/api/classes/" + id, { method: "DELETE" });
                onChanged();
              } catch (e: any) {
                setError(e.message);
              }
            }}
          ><Trash2 className="h-4 w-4" /> Delete class</Button>
        </div>
      </section>
    </div>
  );
}

function Score({ s }: { s: Summary | null }) {
  if (!s || !answered(s.first)) return <span className="text-sm text-muted-foreground">No answers</span>;
  const pct = (g: Summary["first"]) => Math.round((correctIn(g) / answered(g)) * 100) + "%";
  return <span className="figure text-lg font-bold">{pct(s.first)}{answered(s.second) > 0 && <> <span className="text-muted-foreground">→</span> <span className="font-extrabold text-success">{pct(s.second)}</span></>} <span className="font-sans text-sm font-normal text-muted-foreground">correct</span></span>;
}

/** The one thing a teacher came for. */
function Today({ home, shared, onSwap }: { home: ClassHome; shared: string; onSwap: () => void }) {
  const router = useRouter();
  const [own, setOwn] = React.useState<string | null>(shared || null);
  const [busy, setBusy] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const problem = own ?? home.suggestion.problem;
  const check = React.useMemo(() => checkProblem(problem), [problem]);
  const mistakes = React.useMemo(() => (check.ok ? possibleMistakes(problem) : []), [check, problem]);

  const start = async () => {
    setBusy(true);
    try {
      const w = await api<{ id: string }>("/api/warmups", { method: "POST", json: { classId: home.class.id, problem, mistake: own === null ? home.suggestion.mistake : null, source: own === null ? "suggested" : "own" } });
      router.push("/board/" + w.id);
    } catch (e: any) {
      setError(e.message);
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="today" className="field rounded-3xl p-6 sm:p-10">
      <h2 id="today" className="t-h2">{own === null ? "Your next warm-up" : "Your own problem"}</h2>
      {own !== null && (
        <div className="mt-4">
          <label htmlFor="own" className="sr-only">The problem</label>
          <Input id="own" value={own} onChange={(e) => setOwn(e.target.value)} maxLength={200} autoComplete="off" spellCheck={false} placeholder="Solve 3x + 4 = 19" className="h-14 border-2 border-foreground bg-card font-mono text-xl" />
        </div>
      )}
      <div className="mt-4 min-h-[3.5rem] overflow-x-auto text-[clamp(1.9rem,5.4vw,3.6rem)] scroll-thin" aria-live="polite">
        {check.ok ? <Tex className="font-medium">{check.latex}</Tex> : <p className="text-base text-muted-foreground">{check.reason.replace(/\$/g, "")}</p>}
      </div>
      {own === null && <p className="mt-3 text-xl">{home.suggestion.why}</p>}
      {check.ok && (
        <p className="mt-4 max-w-3xl leading-relaxed text-muted-foreground">
          {mistakes.length ? <><span className="font-medium text-foreground">Slate will spot:</span> {mistakes.map((m) => m.title.charAt(0).toLowerCase() + m.title.slice(1)).join("; ")}.</> : "Slate can check every answer, but has no named mistakes for this one. Wrong answers will be shown together."}
        </p>
      )}
      {error && <p className="mt-4 text-sm text-destructive" role="alert">{error}</p>}
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Button variant="brand" size="lg" className="h-12 text-base" disabled={!check.ok || busy} onClick={() => void start()}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />} Start with {home.class.name}</Button>
        {own === null ? (
          <>
            <Button variant="outline" size="lg" className="h-12 px-5" onClick={onSwap}><RefreshCw className="h-4 w-4" /> Another one</Button>
            <Button variant="ghost" size="lg" className="h-12 px-4" onClick={() => setOwn("")}><Pencil className="h-4 w-4" /> Write my own</Button>
          </>
        ) : <Button variant="ghost" size="lg" className="h-12 px-4" onClick={() => setOwn(null)}>Use the suggestion</Button>}
      </div>
      {check.ok && (
        <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-[15px] font-medium">
          <Link href={"/demo?p=" + encodeURIComponent(problem)} className="inline-flex items-center gap-1 text-primary underline decoration-2 underline-offset-4 hover:decoration-current">Preview with a sample class <ArrowRight className="h-3.5 w-3.5" /></Link>
          <button
            type="button" className="inline-flex items-center gap-1.5 text-primary underline decoration-2 underline-offset-4 hover:decoration-current"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(window.location.origin + "/app/teach?p=" + encodeURIComponent(problem));
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              } catch {
                setError("Your browser blocked copying. Share this page's address with ?p= and the problem instead.");
              }
            }}
          ><Link2 className="h-3.5 w-3.5" /> <span aria-live="polite">{copied ? "Link copied" : "Copy a link for a colleague"}</span></button>
        </div>
      )}
    </section>
  );
}
