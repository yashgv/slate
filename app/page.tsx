import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Dot, type DotShape } from "@/components/Dot";
import { DemoRoom } from "@/components/class/DemoRoom";
import { LiveDemo } from "@/components/marketing/LiveDemo";
import { SiteFooter, SiteNav } from "@/components/marketing/SiteChrome";
import { TraceDemo } from "@/components/marketing/TraceDemo";
import { MathText, Tex } from "@/components/math/Tex";
import { Button } from "@/components/ui/button";
import { BRAND } from "@/lib/brand";
import { checkProblem, closeup } from "@/lib/class/model";
import { possibleMistakes } from "@/lib/trace/engine";
import { makeProblem, SKILL_IDS } from "@/lib/trace/problems";
import { SKILLS } from "@/lib/trace/skills";

export const metadata: Metadata = {
  title: { absolute: "Slate · " + BRAND.tagline },
  description: BRAND.promise,
};

/** Five minutes, drawn to scale: three to answer, one to talk, one to try again. */
const ROUTINE: { from: string; title: string; body: string; dots: [DotShape, string, number][] }[] = [
  { from: "0:00", title: "Everyone answers", body: "Put the problem on the board. Students scan the code, pick a nickname and show their working on any phone or laptop. Nobody sees anyone else's answer.", dots: [["whole", "text-foreground", 28]] },
  { from: "3:00", title: "You reveal", body: "Answers sort themselves by mistake. Open the biggest group and ask the class.", dots: [["whole", "text-success", 8], ["slip", "text-rose", 19], ["ring", "text-muted-foreground", 1]] },
  { from: "4:00", title: "They try again", body: "Same idea, new numbers. You see who it helped.", dots: [["whole", "text-success", 24], ["slip", "text-rose", 4]] },
];

const LEGEND: [DotShape, string, string][] = [
  ["whole", "text-success", "Right"],
  ["slip", "text-rose", "One step slipped"],
  ["half", "text-foreground", "Right so far, not finished"],
  ["ring", "text-muted-foreground", "Not sure yet"],
];

/** Real output, computed when the page is built: a problem, a wrong answer, and what Slate says about it. */
const SPOTTED = [
  ["Solve 5x + 3 = 2x + 12", "moved-without-sign"],
  ["Work out 1/2 + 1/3", "tops-and-bottoms"],
  ["Expand (2x + 3)^2", "coefficient-not-squared"],
  ["Evaluate x^2 - 4x when x = -3", "negative-power-sign"],
  ["Solve 2(x + 3) = 16", "distributed-first-only"],
  ["Differentiate sin(x^2 + 1)", "forgot-inner-derivative"],
].flatMap(([problem, id]) => {
  const m = possibleMistakes(problem).find((x) => x.id === id);
  const c = checkProblem(problem);
  const up = m && closeup(problem, m.answer);
  return m && c.ok && up?.wrongLatex ? [{ id, latex: c.latex, wrong: up.wrongLatex, title: m.title, ask: up.ask }] : [];
});

const TOPICS = SKILL_IDS.map((id) => {
  const problem = makeProblem(id, 3);
  const c = checkProblem(problem);
  return { id, title: SKILLS[id].title, problem, latex: c.ok ? c.latex : problem };
});

export default function Landing() {
  return (
    <>
      <SiteNav />
      <main id="main">
        <section className="field">
          <div className="mx-auto max-w-6xl px-4 pb-16 pt-8 sm:px-6 lg:pb-20 lg:pt-10">
            <h1 className="t-poster [text-wrap:balance] dark:text-brand">{BRAND.tagline}</h1>
            <div className="mt-6 flex flex-wrap items-end justify-between gap-x-12 gap-y-6">
              <p className="max-w-xl text-xl leading-snug">
                A five-minute maths warm-up. Your class answers on their phones, Slate groups them by the mistake behind each answer, and you teach the one that matters.
              </p>
              <div className="flex flex-wrap gap-3">
                <Button asChild variant="brand" size="lg"><Link href="/app/teach">Set up a class <ArrowRight className="h-4 w-4" /></Link></Button>
                <Button asChild variant="outline" size="lg"><Link href="/join">I have a code</Link></Button>
              </div>
            </div>
            <div id="demo" className="dark mt-7 scroll-mt-24">
              <DemoRoom problem="Expand (x + 3)^2" embedded />
            </div>
            <p className="mt-4 font-medium">Go on, run it. The 28 students are pretend; everything else is what you&apos;ll get.</p>
          </div>
        </section>

        <section id="spots" aria-labelledby="spots-h" className="scroll-mt-16 bg-card">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:py-28">
            <div className="grid gap-x-16 gap-y-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-end">
              <div>
                <h2 id="spots-h" className="t-display [text-wrap:balance]">A wrong answer is a right one that slipped.</h2>
                <p className="mt-5 max-w-2xl text-lg leading-relaxed text-muted-foreground">Slate finds the step. It names a mistake only when the student&apos;s line is exactly what that mistake produces. If it isn&apos;t sure, it says so and shows you the answer. No AI marks your class.</p>
              </div>
              <ul className="space-y-3 text-lg">
                {LEGEND.map(([shape, color, label]) => <li key={label} className="flex items-center gap-4"><Dot shape={shape} className={"h-6 w-6 " + color} /> {label}</li>)}
              </ul>
            </div>
            <ul className="mt-14 border-t-2 border-foreground">
              {SPOTTED.map((m) => (
                <li key={m.id} className="heals grid gap-x-10 gap-y-4 border-b border-border py-6 md:grid-cols-[minmax(0,19rem)_minmax(0,1fr)]">
                  <div className="squared self-start rounded-lg px-4 py-3 elev-1">
                    <p className="overflow-x-auto text-lg scroll-thin"><Tex>{m.latex}</Tex></p>
                    <p className="mt-1 overflow-x-auto text-2xl text-rose scroll-thin"><Tex>{m.wrong}</Tex></p>
                  </div>
                  <div className="self-center">
                    <h3 className="flex items-baseline gap-4 text-[1.7rem] font-extrabold leading-[1.1] tracking-[-0.02em]"><Dot shape="slip" className="h-5 w-5 text-rose" /> {m.title}</h3>
                    <p className="mt-2 pl-9 text-lg text-muted-foreground"><span className="font-semibold text-foreground">Ask the class:</span> <MathText>{m.ask}</MathText></p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="how" aria-labelledby="how-h" className="scroll-mt-16">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:py-28">
            <h2 id="how-h" className="t-display">Five minutes, start to finish.</h2>
            <p className="mt-5 max-w-2xl text-lg leading-relaxed text-muted-foreground">Nothing to prepare. The problem is already chosen from what your class got wrong last time. Use it, swap it, or type your own.</p>
            <ol className="mt-12 grid gap-x-1 gap-y-10 lg:grid-cols-[3fr_1fr_1fr]">
              {ROUTINE.map((r) => (
                <li key={r.from}>
                  <div className="flex min-h-[6.5rem] flex-wrap content-center gap-x-[0.4rem] gap-y-3 bg-card px-4 py-4 elev-1" aria-hidden="true">
                    {r.dots.flatMap(([shape, color, n], j) => Array.from({ length: n }, (_, i) => <Dot key={j + "-" + i} shape={shape} className={"h-3 w-3 " + color} />))}
                  </div>
                  <p className="figure mt-4 text-4xl font-extrabold leading-none">{r.from}</p>
                  <h3 className="t-h2 mt-3">{r.title}</h3>
                  <p className="mt-1.5 max-w-md pr-4 leading-relaxed text-muted-foreground">{r.body}</p>
                </li>
              ))}
            </ol>
            <p className="mt-12 max-w-2xl border-t-2 border-foreground pt-5 text-lg"><span className="figure font-extrabold">5:00</span> The next warm-up is ready, and it tells you why it was picked.</p>
          </div>
        </section>

        <section id="privacy" aria-labelledby="privacy-h" className="dark scroll-mt-16 bg-sidebar text-foreground">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:py-28">
            <h2 id="privacy-h" className="t-display max-w-4xl [text-wrap:balance]">Mistakes go on the board. <span className="text-brand">Names never do.</span></h2>
            <dl className="mt-12 grid gap-x-12 gap-y-8 md:grid-cols-2">
              {[
                ["No accounts, no emails", "A nickname is enough to join."],
                ["Gone after 30 days", "Nicknames and answers are deleted. You keep the class's counts."],
                ["No following students around", "One warm-up can't be linked to the next, not even by you."],
                ["Nothing goes to an AI company", "Answers are checked on Slate's own server."],
              ].map(([t, d]) => <div key={t} className="border-t border-border pt-5"><dt className="t-h2">{t}</dt><dd className="mt-1.5 text-lg text-muted-foreground">{d}</dd></div>)}
            </dl>
          </div>
        </section>

        <section id="scope" aria-labelledby="scope-h" className="scroll-mt-16 bg-card">
          <div className="mx-auto grid max-w-6xl gap-x-16 gap-y-8 px-4 py-20 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:py-28">
            <div>
              <h2 id="scope-h" className="t-display">What it covers</h2>
              <p className="mt-5 text-lg leading-relaxed text-muted-foreground">Pick one to try it with the pretend class.</p>
              <p className="mt-4 text-muted-foreground">Not yet: simultaneous and quadratic equations, geometry, statistics, integration, or photos of handwritten work.</p>
            </div>
            <ul className="border-t-2 border-foreground">
              {TOPICS.map((t) => (
                <li key={t.id} className="border-b border-border">
                  <Link href={"/demo?p=" + encodeURIComponent(t.problem)} aria-label={"Try " + t.title + " with a pretend class"} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-2 py-3 hover:bg-brand hover:text-[hsl(185_37%_11%)]">
                    <span className="font-display text-xl font-bold">{t.title}</span>
                    <span className="text-lg"><Tex>{t.latex}</Tex></span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="trace" aria-labelledby="trace-h" className="scroll-mt-16">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:py-28">
            <h2 id="trace-h" className="t-display max-w-3xl [text-wrap:balance]">Stuck on homework? Same help.</h2>
            <p className="mt-5 max-w-2xl text-lg leading-relaxed text-muted-foreground">Paste the working and see the exact step that slipped. Change the lines below and watch.</p>
            <div className="mt-10"><TraceDemo /></div>
          </div>
        </section>

        <section id="example" aria-labelledby="more-h" className="scroll-mt-16 bg-card">
          <div className="mx-auto grid max-w-6xl gap-12 px-4 py-20 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:items-center lg:py-28">
            <div>
              <h2 id="more-h" className="t-display [text-wrap:balance]">For days a picture says it better</h2>
              <p className="mt-5 text-lg leading-relaxed text-muted-foreground">In a lab, the class changes one number and watches the idea respond. Animated lessons turn a topic into a short video; those take several minutes to make, so do it ahead of time.</p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Button asChild variant="outline"><Link href="/app/lab">Open the labs</Link></Button>
                <Button asChild variant="outline"><Link href="/gallery">See lessons people made</Link></Button>
              </div>
            </div>
            <LiveDemo />
          </div>
        </section>

        <section className="field heals relative overflow-hidden">
          <Dot shape="slip" className="pointer-events-none absolute -right-24 top-1/2 !hidden h-[20rem] w-[20rem] -translate-y-1/2 dark:text-brand md:!block lg:right-24" />
          <div className="relative mx-auto max-w-6xl px-4 py-24 sm:px-6 lg:py-36">
            <h2 className="t-poster max-w-[9ch]">Try it next lesson.</h2>
            <Button asChild variant="brand" size="lg" className="mt-9"><Link href="/app/teach">Set up a class <ArrowRight className="h-4 w-4" /></Link></Button>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
