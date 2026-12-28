"use client";

/**
 * The board: what the class sees on the projector. It draws a BoardState and
 * nothing else, so the live room and the demo are the same screen. No names
 * appear here, ever: only counts and maths.
 */
import * as React from "react";
import Link from "next/link";
import { ArrowRight, Eye, Maximize } from "lucide-react";
import { Dot, type DotShape } from "@/components/Dot";
import { Lockup } from "@/components/Logo";
import { MathText, Tex } from "@/components/math/Tex";
import { TraceSceneView } from "@/components/trace/scenes";
import { Button } from "@/components/ui/button";
import { answered, checkProblem, correctIn, type BoardState, type Closeup, type Group, type Kind, type Phase } from "@/lib/class/model";
import { cn } from "@/lib/utils";
import { QR } from "./QR";

export const LOOK: Record<Kind, { shape: DotShape; text: string }> = {
  correct: { shape: "whole", text: "text-success" },
  mistake: { shape: "slip", text: "text-rose" },
  other: { shape: "slip", text: "text-warning" },
  unfinished: { shape: "half", text: "text-foreground" },
  unsure: { shape: "ring", text: "text-muted-foreground" },
  review: { shape: "ring", text: "text-warning" },
};

const PHASE_LABEL: Record<Phase, string> = { answer: "Answer", reveal: "Discuss", retry: "Try again", done: "Results" };
const ACTION: Partial<Record<Phase, string>> = { answer: "Reveal answers", reveal: "Try a new one", retry: "See what changed" };

export type BoardProps = {
  state: BoardState;
  title: string;
  /** Where students go, e.g. https://slate.example/join. */
  joinBase: string | null;
  onNext: () => void;
  busy?: boolean;
  notice?: string | null;
  /** Shown inside a page (the landing demo) instead of filling the screen. */
  embedded?: boolean;
  sample?: boolean;
  /** The buttons at the end. */
  finale?: React.ReactNode;
  exit?: { href: string; label: string };
};

export function Board({ state: s, title, joinBase, onNext, busy, notice, embedded, sample, finale, exit }: BoardProps) {
  const root = React.useRef<HTMLDivElement>(null);
  const waiting = s.phase === "answer" || s.phase === "retry";
  const canGo = s.phase !== "done" && !(s.phase === "answer" && s.answered === 0) && !busy;

  // A presenter's remote sends Page Down. Not in the demo: it would steal scrolling from the page around it.
  React.useEffect(() => {
    if (embedded) return;
    const key = (e: KeyboardEvent) => {
      if (e.repeat || (e.key !== "PageDown" && e.key !== "ArrowRight")) return;
      if ((e.target as HTMLElement).closest("input, textarea, select")) return;
      e.preventDefault();
      if (canGo) onNext();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [embedded, canGo, onNext]);

  return (
    <div ref={root} className={cn("flex flex-col bg-background text-foreground", embedded ? "min-h-[26rem] rounded-3xl" : "min-h-screen")}>
      <header className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b px-4 py-3 sm:px-8">
        {!embedded && <Link href="/" aria-label="Slate home"><Lockup /></Link>}
        <p className="font-medium">{title}</p>
        {sample && <span className="text-sm text-muted-foreground">Pretend students</span>}
        <ol className="ml-auto hidden items-center gap-1 text-sm sm:flex" aria-label="Where we are">
          {(Object.keys(PHASE_LABEL) as Phase[]).map((p) => (
            <li key={p} aria-current={p === s.phase ? "step" : undefined} className={cn("rounded-full px-3 py-1", p === s.phase ? "bg-primary font-bold text-primary-foreground" : "text-muted-foreground")}>{PHASE_LABEL[p]}</li>
          ))}
        </ol>
        {!embedded && (
          <Button variant="ghost" size="icon" aria-label="Full screen" onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : root.current?.requestFullscreen())}><Maximize className="h-4 w-4" /></Button>
        )}
        {exit && <Button asChild variant="ghost" size="sm"><Link href={exit.href}>{exit.label}</Link></Button>}
      </header>

      <main id={embedded ? undefined : "main"} className="flex flex-1 flex-col px-4 py-6 sm:px-8 sm:py-8">
        {waiting && <Answering key={s.phase} s={s} joinBase={joinBase} embedded={embedded} />}
        {s.phase === "reveal" && s.first && <Reveal s={s} embedded={embedded} />}
        {s.phase === "done" && <Results s={s} finale={finale} />}
      </main>

      {s.phase !== "done" && (
        <footer className={cn("flex flex-wrap items-center gap-4 border-t bg-background px-4 py-4 sm:px-8", embedded ? "rounded-b-3xl" : "sticky bottom-0 z-10")}>
          <p className="text-sm text-muted-foreground" role="status">
            {notice ?? (s.phase === "answer" && !s.answered ? "Waiting for the first answer." : waiting ? "Answers stay hidden until you're ready." : "Pick a group to talk about it.")}
          </p>
          <Button variant="brand" size="lg" className="ml-auto h-12 text-base" onClick={onNext} disabled={!canGo}>
            {ACTION[s.phase]} <ArrowRight className="h-4 w-4" />
          </Button>
        </footer>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Answering (both rounds)
// ---------------------------------------------------------------------------

function Answering({ s, joinBase, embedded }: { s: BoardState; joinBase: string | null; embedded?: boolean }) {
  const retry = s.phase === "retry";
  const total = Math.max(s.joined, s.answered);
  return (
    <div className={cn("grid flex-1 content-center", embedded ? "gap-6" : "gap-10", !retry && s.code && "lg:grid-cols-[minmax(0,1fr)_20rem]")}>
      <div className="flex min-w-0 flex-col justify-center">
        <p className="text-lg text-muted-foreground">{retry ? "Same idea, new numbers. On your own this time." : "Show your working, one step per line."}</p>
        <div className={cn("mt-4 overflow-x-auto scroll-thin", embedded ? "text-[clamp(1.8rem,4.6vw,3.2rem)]" : "text-[clamp(1.9rem,5vw,4rem)]")}>
          <Tex className="font-medium">{retry ? s.retryLatex : s.latex}</Tex>
        </div>
        <div className={embedded ? "mt-6" : "mt-10"}>
          <p className="flex items-baseline gap-3" aria-live="polite">
            <span className="figure text-6xl font-extrabold">{s.answered}</span>
            <span className="text-lg text-muted-foreground">{s.joined ? "of " + total + " answered" : "answered"}</span>
          </p>
          <div className="mt-4 flex max-w-2xl flex-wrap gap-2" aria-hidden="true">
            {Array.from({ length: total }, (_, i) => (
              <Dot key={i} shape={i < s.answered ? "whole" : "ring"} className={cn("h-6 w-6 transition-colors duration-300", i < s.answered ? "text-primary" : "text-border")} />
            ))}
          </div>
        </div>
      </div>
      {!retry && s.code && (
        <aside className="self-center rounded-2xl bg-card p-6 text-center elev-1" aria-label="How to join">
          {joinBase && <QR text={joinBase + "/" + s.code} className="mx-auto w-full max-w-[13rem] rounded-lg" />}
          {joinBase && <p className="mt-4 text-sm text-muted-foreground">or go to <span className="block break-all text-base font-medium text-foreground">{joinBase.replace(/^https?:\/\//, "")}</span></p>}
          <p className="figure mt-3 text-5xl font-extrabold tracking-[0.06em]" aria-label={"Code " + s.code.split("").join(" ")}>{s.code.slice(0, 3)} {s.code.slice(3)}</p>
        </aside>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// The reveal: every answer flies to its group
// ---------------------------------------------------------------------------

function Reveal({ s, embedded }: { s: BoardState; embedded?: boolean }) {
  const [open, setOpen] = React.useState<string | null>(null);
  const groups = s.first!;
  const close = open ? s.closeups[open] : null;
  return (
    <div className={cn("grid flex-1 gap-8", !embedded && "content-start", "lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]")}>
      <div className="min-w-0">
        <div className="overflow-x-auto text-3xl scroll-thin"><Tex className="font-medium">{s.latex}</Tex></div>
        <GroupRows groups={groups} open={open} onOpen={(k) => setOpen(k)} canOpen={(g) => Boolean(s.closeups[g.key])} />
      </div>
      <div className="min-w-0">
        {close ? <CloseupPanel key={open} c={close} group={groups.find((g) => g.key === open)!} /> : (
          <div className="grid h-full min-h-[16rem] place-items-center rounded-2xl bg-secondary p-8 text-center">
            <div>
              <p className="t-h1">What do you notice?</p>
              <p className="mx-auto mt-3 max-w-xs text-lg text-muted-foreground">Give the class a moment to look, then pick a group on the left.</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** Where a dot starts before it flies home: scattered, but the same every time. */
const scatter = (i: number) => ({ x: ((i * 137) % 420) - 60, y: ((i * 89) % 260) - 130 });

export function GroupRows({ groups, open, onOpen, canOpen, still = false }: { groups: Group[]; open?: string | null; onOpen?: (key: string) => void; canOpen?: (g: Group) => boolean; /** Already settled, for a report. */ still?: boolean }) {
  // Everyone flies in as a whole dot. Then the mistakes slip.
  const [home, setHome] = React.useState(still);
  const [landed, setLanded] = React.useState(still);
  React.useEffect(() => {
    if (still) return;
    const a = setTimeout(() => setHome(true), 80);
    const b = setTimeout(() => setLanded(true), 1250);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [still]);
  const small = answered(groups) > 60;
  let n = 0;
  return (
    <ul className="mt-6 space-y-2.5">
      {groups.map((g) => {
        const look = LOOK[g.kind];
        const start = n;
        n += g.count;
        const can = onOpen && (canOpen?.(g) ?? true);
        const body = (
          <>
            <span className="flex items-start gap-3">
              <span className="figure w-[3.4rem] shrink-0 text-5xl font-extrabold leading-[0.85]">{g.count}</span>
              <span className="min-w-0 flex-1">
                <span className="block font-display text-xl font-bold leading-snug">{g.title}</span>
                {g.examples.length > 0 && (
                  <span className="mt-1 flex flex-wrap gap-x-6 gap-y-1 text-2xl text-foreground/85">
                    {(g.kind === "other" ? g.examples : g.examples.slice(0, 1)).map((x) => <Tex key={x.latex}>{x.latex}</Tex>)}
                  </span>
                )}
              </span>
            </span>
            <span className="mt-4 flex flex-wrap gap-x-1.5 gap-y-2.5 pb-1 pl-[4.15rem]" aria-hidden="true">
              {Array.from({ length: g.count }, (_, i) => {
                const from = scatter(start + i);
                return (
                  <Dot
                    key={i} shape={landed ? look.shape : "whole"} className={cn(landed ? look.text : "text-foreground", small ? "h-2.5 w-2.5" : "h-[18px] w-[18px]")}
                    style={{
                      transform: home ? "none" : `translate(${from.x}px, ${from.y}px) scale(0.7)`, opacity: home ? 1 : 0.25,
                      transition: `transform 900ms cubic-bezier(.2,.9,.25,1) ${((start + i) * 22) % 700}ms, opacity 500ms ease ${((start + i) * 22) % 700}ms, color 300ms ease`,
                    }}
                  />
                );
              })}
            </span>
          </>
        );
        const cls = cn("block w-full rounded-2xl p-4 text-left", open === g.key ? "on-brand" : "bg-card elev-1");
        return (
          <li key={g.key}>
            {can ? <button type="button" onClick={() => onOpen!(g.key)} aria-pressed={open === g.key} className={cn(cls, "transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring", open !== g.key && "hover:bg-accent")}>{body}</button> : <div className={cls}>{body}</div>}
          </li>
        );
      })}
    </ul>
  );
}

function CloseupPanel({ c, group }: { c: Closeup; group: Group }) {
  // Ask first; the explanation waits for the teacher.
  const [why, setWhy] = React.useState(false);
  return (
    <section className="space-y-5" aria-label={group.title}>
      {c.wrongLatex && <div className="squared flex items-center gap-4 overflow-x-auto rounded-2xl px-5 py-5 text-4xl elev-1 scroll-thin"><Dot shape="slip" className="h-6 w-6 text-rose" /><Tex>{c.wrongLatex}</Tex></div>}
      <p className="font-display text-[1.7rem] font-bold leading-[1.2] tracking-[-0.01em] [text-wrap:pretty]"><MathText>{c.ask}</MathText></p>
      {!why ? (
        <Button variant="outline" size="lg" onClick={() => setWhy(true)}><Eye className="h-4 w-4" /> Show why</Button>
      ) : (
        <div className="space-y-5 duration-500 animate-in fade-in slide-in-from-bottom-2">
          {c.summary && <p className="text-lg leading-relaxed"><MathText>{c.summary}</MathText></p>}
          {c.scene && <TraceSceneView scene={c.scene} />}
          {c.worked.length > 0 && (
            <ol className="space-y-2 rounded-2xl bg-card p-5 elev-1">
              {c.worked.map((l, i) => (
                <li key={i} className="grid gap-x-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,14rem)]">
                  <span className="overflow-x-auto text-xl scroll-thin"><Tex>{l.latex}</Tex></span>
                  {l.why && <span className="self-center text-base text-muted-foreground"><MathText>{l.why}</MathText></span>}
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Results: what changed, and what's next
// ---------------------------------------------------------------------------

const pct = (n: number, of: number) => (of ? Math.round((n / of) * 100) : 0);

export function BeforeAfter({ first, second, still }: { first: Group[]; second: Group[]; /** Show the result, not the change. */ still?: boolean }) {
  const rows = [["First try", first], ["After talking about it", second]] as const;
  return (
    <div className="space-y-5">
      {rows.filter(([, g]) => answered(g)).map(([label, g]) => (
        <div key={label}>
          <div className="flex items-baseline justify-between gap-4">
            <p className="text-lg text-muted-foreground">{label}</p>
            <p><span className="figure text-6xl font-extrabold">{pct(correctIn(g), answered(g))}%</span> <span className="text-muted-foreground">correct ({correctIn(g)} of {answered(g)})</span></p>
          </div>
          <ClassDots groups={g} from={g === second && !still ? first : null} />
        </div>
      ))}
    </div>
  );
}

/** The whole class, one dot each. Given how it stood before, the dots start there and put themselves right. */
function ClassDots({ groups, from }: { groups: Group[]; from: Group[] | null }) {
  const [now, setNow] = React.useState(!from);
  React.useEffect(() => {
    if (!from) return;
    const t = setTimeout(() => setNow(true), 700);
    return () => clearTimeout(t);
  }, [from]);
  const spread = (gs: Group[]) => gs.flatMap((g) => Array.from({ length: g.count }, () => g.kind));
  const after = spread(groups);
  const before = from ? spread(from) : after;
  return (
    <div className="mt-3 flex flex-wrap gap-x-1.5 gap-y-2.5 py-1" aria-hidden="true">
      {after.map((kind, i) => {
        const look = LOOK[now ? kind : before[i] ?? kind];
        return <Dot key={i} shape={look.shape} className={cn("transition-colors duration-500", look.text, after.length > 60 ? "h-2.5 w-2.5" : "h-[18px] w-[18px]")} />;
      })}
    </div>
  );
}

function Results({ s, finale }: { s: BoardState; finale?: React.ReactNode }) {
  const first = s.first ?? [];
  const second = s.second ?? [];
  if (!answered(first)) return <div className="grid flex-1 place-items-center text-center"><div><p className="text-xl font-medium">This warm-up ended before anyone answered.</p><div className="mt-5 flex flex-wrap justify-center gap-3">{finale}</div></div></div>;
  return (
    <div className="mx-auto grid w-full max-w-6xl flex-1 content-center gap-10 lg:grid-cols-2">
      <div>
        <h2 className="t-display">{answered(second) && correctIn(second) / answered(second) > correctIn(first) / answered(first) ? "That worked." : "Here's where the class is."}</h2>
        <div className="mt-6"><BeforeAfter first={first} second={second} /></div>
        {s.changes.some((c) => c.triedAgain > 0) && (
          <ul className="mt-8 divide-y">
            {s.changes.filter((c) => c.triedAgain > 0).slice(0, 4).map((c) => (
              <li key={c.key} className="flex items-center gap-4 py-3">
                <span className="min-w-0 flex-1 flex items-center gap-3 text-lg"><Dot shape={c.still ? "slip" : "whole"} className={cn("h-4 w-4", c.still ? "text-rose" : "text-success")} /> {c.title}</span>
                <span className="figure text-3xl font-extrabold" aria-label={c.triedAgain + " before, " + c.still + " after"}>{c.triedAgain} <span className="text-muted-foreground">→</span> <span className={c.still < c.triedAgain ? "text-success" : ""}>{c.still}</span></span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {s.next && (
        <section className="on-brand self-center rounded-2xl p-7 sm:p-9" aria-label="Next warm-up">
          <p className="t-h2">Your next warm-up is ready</p>
          <div className="mt-5 overflow-x-auto text-4xl scroll-thin"><ProblemTex problem={s.next.problem} /></div>
          <p className="mt-4 text-lg text-muted-foreground">{s.next.why}</p>
          {finale && <div className="mt-6 flex flex-wrap gap-3">{finale}</div>}
        </section>
      )}
    </div>
  );
}

/** A problem statement, typeset. */
export function ProblemTex({ problem, className }: { problem: string; className?: string }) {
  const c = React.useMemo(() => checkProblem(problem), [problem]);
  return c.ok ? <Tex className={className}>{c.latex}</Tex> : <span className={className}>{problem}</span>;
}
