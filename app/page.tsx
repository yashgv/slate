import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check, Clapperboard, Compass, FlaskConical, Lock, PenLine, ScanSearch, Share2, Target } from "lucide-react";
import { LiveDemo } from "@/components/marketing/LiveDemo";
import { SiteFooter, SiteNav } from "@/components/marketing/SiteChrome";
import { TraceDemo } from "@/components/marketing/TraceDemo";
import { Button } from "@/components/ui/button";
import { BRAND } from "@/lib/brand";
import { DOMAIN_IDS, DOMAINS } from "@/lib/domains";

export const metadata: Metadata = {
  title: { absolute: "Slate · " + BRAND.tagline },
  description: BRAND.promise,
};

const ICONS = { explore: Compass, trace: ScanSearch, motion: Clapperboard, lab: FlaskConical, practice: Target, studio: PenLine } as const;

const STEPS = [
  { title: "Ask", body: "A concept, a problem, an algorithm or your own notes. Slate reads the domain and the concept without a model call, and tells you what it read." },
  { title: "Slate picks the picture", body: "An animation, an experiment you can change, a step-by-step derivation or a structured explanation: whichever shows the idea, not whichever looks busiest." },
  { title: "Checked before you see it", body: "Formulas are tested, derivation steps verified, and every lab and template computes its numbers from the same function. What cannot be checked is labelled unverified." },
  { title: "Then you do it", body: "Predict before the reveal, solve a new problem, and progress moves only when you get it right on your own." },
];

const AUDIENCES = [
  { who: "Students", what: "Paste your working and find the exact step that breaks; open a lab and move the variable that confuses you; practise until you can do it unaided." },
  { who: "Teachers and creators", what: "Start from a lab or a sentence, edit the storyboard scene by scene, render a preview then the final video, and share a collection with your class." },
  { who: "Engineers and data people", what: "See gradient descent diverge, watch sorting and graph search run step by step, and turn the same run into a video for a design review." },
  { who: "Researchers and the curious", what: "Explain an idea at four depths, from intuition to expert, with every checkable claim checked and every unchecked one marked." },
];

export default function Landing() {
  const supported = DOMAIN_IDS.filter((d) => DOMAINS[d].supported.length);
  return (
    <>
      <SiteNav />
      <main id="main">
        {/* Hero */}
        <section className="mx-auto grid max-w-6xl grid-cols-1 gap-12 px-4 pb-20 pt-14 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:items-center lg:pt-20">
          <div>
            <p className="t-meta">Slate · visual explanations you can check</p>
            <h1 className="t-display mt-5 [text-wrap:balance]">
              Complex ideas. <span className="text-brand">Crystal-clear</span> understanding.
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted-foreground">
              Explore concepts through beautiful animations, interactive experiments and evidence-based explanations. Don&apos;t just learn what happens.
              Discover why.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild variant="brand" size="lg">
                <Link href="/app">
                  Start exploring <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button asChild variant="outline" size="lg">
                <a href="#example">Watch an example</a>
              </Button>
            </div>
            <p className="mt-5 flex items-center gap-2 text-sm text-muted-foreground">
              <Lock className="h-3.5 w-3.5 text-success" /> No account needed. Private until you share.
            </p>
          </div>
          <LiveDemo />
        </section>

        {/* Six experiences */}
        <section aria-labelledby="six-h" className="border-t bg-card/60">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
            <Heading id="six-h" kicker="One idea, six ways in" title={BRAND.philosophy} />
            <ul className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {BRAND.experiences.map((x) => {
                const Icon = ICONS[x.id];
                return (
                  <li key={x.id} className="rounded-2xl bg-card p-5 elev-1">
                    <Icon className="h-5 w-5 text-primary" />
                    <h3 className="t-h3 mt-3">{x.name}</h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{x.line}</p>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        {/* How it works */}
        <section id="how" aria-labelledby="how-h" className="scroll-mt-20 border-t">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
            <Heading id="how-h" kicker="How it works" title="Understanding first. Decoration never." />
            <ol className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-4">
              {STEPS.map((s, i) => (
                <li key={s.title} className="rounded-2xl border p-5">
                  <span className="figure text-sm text-primary">0{i + 1}</span>
                  <h3 className="t-h3 mt-2">{s.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{s.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Motion + Lab: the same run, twice */}
        <section id="example" aria-labelledby="motion-h" className="scroll-mt-20 border-t bg-card/60">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
            <Heading
              id="motion-h"
              kicker="Motion and Lab"
              title="The video and the experiment are the same computation."
              body="This video was rendered by Manim from the gradient-descent lab's own settings, with no AI involved. Open the lab and the browser steps through exactly these iterates, live, as you move the learning rate."
            />
            <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-start">
              <figure className="overflow-hidden rounded-2xl surface-stage elev-2">
                <video controls preload="none" poster="/examples/gradient-descent.jpg" className="block aspect-video w-full" aria-describedby="example-caption">
                  <source src="/examples/gradient-descent.mp4" type="video/mp4" />
                </video>
                <figcaption id="example-caption" className="px-4 py-3 text-sm text-stage-foreground/80">
                  Gradient descent with η = 0.4 on L(x) = ½(x − 1)² + ½. Rendered by the descent template (Manim Community 0.21), preview quality.
                </figcaption>
              </figure>
              <div className="space-y-4">
                {[
                  ["Scene plans, not random code", "Every lesson is a typed, versioned storyboard. Scenes a trusted template covers compile with no model call; the rest are generated, sandboxed and checked before they render."],
                  ["Preview first, final when you want it", "Renders run in the background in an isolated worker with no network access. Identical scenes are cached by content, so a re-render redoes only what changed."],
                  ["Interaction without re-rendering", "Sliders never regenerate the video. The lab recomputes in your browser in milliseconds from the same parameter model the video was rendered from."],
                ].map(([t, b]) => (
                  <div key={t} className="rounded-2xl bg-card p-5 elev-1">
                    <h3 className="t-h3">{t}</h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{b}</p>
                  </div>
                ))}
                <Button asChild variant="outline">
                  <Link href="/app/lab/descent">
                    Open the gradient descent lab <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              </div>
            </div>
          </div>
        </section>

        {/* Trace */}
        <section id="trace" aria-labelledby="trace-h" className="scroll-mt-20 border-t">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
            <Heading
              id="trace-h"
              kicker="Trace"
              title="Find the exact step where the reasoning breaks."
              body="Edit the working below. Slate's own checker, not a language model, compares every step with the truth, and says whether its evidence is an exact proof or agreement at sampled points. Runs entirely in your browser."
            />
            <div className="mt-10">
              <TraceDemo />
            </div>
          </div>
        </section>

        {/* Use cases */}
        <section aria-labelledby="who-h" className="border-t bg-card/60">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
            <Heading id="who-h" kicker="Who it is for" title="For anyone who wants to see why, not just what." />
            <ul className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-2">
              {AUDIENCES.map((a) => (
                <li key={a.who} className="rounded-2xl bg-card p-5 elev-1">
                  <h3 className="t-h3">{a.who}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{a.what}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Scope, honestly */}
        <section id="scope" aria-labelledby="scope-h" className="scroll-mt-20 border-t">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
            <Heading
              id="scope-h"
              kicker="What works today"
              title="Every topic below has a working lab, template or checker."
              body="Slate will try to explain anything, but it only claims what it has built and tested. Everything else is explained without live checking, and labelled that way."
            />
            <div className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
              {supported.map((d) => (
                <div key={d} className="rounded-2xl border p-5">
                  <h3 className="t-h3">{DOMAINS[d].name}</h3>
                  <ul className="mt-3 space-y-1.5 text-sm">
                    {DOMAINS[d].supported.map((t) => (
                      <li key={t} className="flex items-start gap-2">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" /> {t}
                      </li>
                    ))}
                  </ul>
                  {DOMAINS[d].planned.length > 0 && <p className="mt-3 text-xs leading-relaxed text-muted-foreground">Not yet: {DOMAINS[d].planned.slice(0, 4).join(", ")}.</p>}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Privacy */}
        <section id="privacy" aria-labelledby="privacy-h" className="scroll-mt-20 border-t bg-card/60">
          <div className="mx-auto grid max-w-6xl grid-cols-1 gap-10 px-4 py-20 sm:px-6 md:grid-cols-2">
            <Heading id="privacy-h" kicker="Privacy" title="Your learning belongs to you." />
            <ul className="space-y-3 text-[15px] leading-relaxed">
              {[
                "Private by default. No account needed; with one, your work follows you, and nobody else.",
                "Share with a link you control: unlisted or public, with an expiry, revocable one link at a time.",
                "Nothing you write, upload or answer is sent to analytics. Videos are served only to you or to a live link.",
                "Download everything as JSON, or delete it all, from Settings, any time.",
              ].map((t) => (
                <li key={t} className="flex gap-3">
                  <Share2 className="mt-1 h-4 w-4 shrink-0 text-primary" /> {t}
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* CTA */}
        <section className="border-t">
          <div className="mx-auto max-w-6xl px-4 py-24 text-center sm:px-6">
            <h2 className="t-display mx-auto max-w-3xl [text-wrap:balance]">{BRAND.tagline}</h2>
            <p className="mx-auto mt-5 max-w-xl text-lg text-muted-foreground">{BRAND.short}</p>
            <Button asChild variant="brand" size="lg" className="mt-8">
              <Link href="/app">
                Start exploring <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}

function Heading({ id, kicker, title, body }: { id: string; kicker: string; title: string; body?: string }) {
  return (
    <div className="max-w-3xl">
      <p className="t-meta">{kicker}</p>
      <h2 id={id} className="mt-3 text-[clamp(1.8rem,3.4vw,2.6rem)] font-semibold leading-[1.08] tracking-[-0.03em] [text-wrap:balance]">
        {title}
      </h2>
      {body && <p className="mt-4 text-[17px] leading-relaxed text-muted-foreground">{body}</p>}
    </div>
  );
}
