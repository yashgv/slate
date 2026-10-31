import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, SquareFunction } from "lucide-react";
import { PageHeader } from "@/components/dashboard/Shell";
import { DOMAIN_IDS, DOMAINS } from "@/lib/domains";
import { LABS } from "@/lib/labs";

export const metadata: Metadata = { title: "Lab" };

/** Every built-in experiment, by domain, plus an honest list of what is not built yet. */
export default function LabIndex() {
  const groups = DOMAIN_IDS.map((d) => ({ d: DOMAINS[d], labs: LABS.filter((l) => l.domain === d) })).filter((g) => g.labs.length);
  return (
    <main id="main" className="mx-auto w-full max-w-6xl space-y-10 px-4 pb-20 pt-8 sm:px-8 lg:pt-12">
      <PageHeader
        title="Lab"
        description="Experiments you can change. Every slider updates the picture instantly in your browser, from the same computation the lesson videos are rendered from."
      />
      {groups.map(({ d, labs }) => (
        <section key={d.id} aria-labelledby={"lab-" + d.id}>
          <h2 id={"lab-" + d.id} className="t-h2">
            {d.name}
          </h2>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {labs.map((l) => (
              <li key={l.id}>
                <Link href={"/app/lab/" + l.id} className="group flex h-full flex-col rounded-xl bg-card p-4 elev-1 transition-shadow hover:elev-2">
                  <span className="text-sm font-medium">{l.title}</span>
                  <span className="mt-1 flex-1 text-sm leading-relaxed text-muted-foreground">{l.question}</span>
                  <span className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-primary">
                    Open <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                  </span>
                </Link>
              </li>
            ))}
            {d.id === "mathematics" && (
              <li>
                <Link href="/app/lab/expressions" className="group flex h-full flex-col rounded-xl border border-dashed p-4 transition-colors hover:bg-card">
                  <span className="flex items-center gap-2 text-sm font-medium">
                    <SquareFunction className="h-4 w-4 text-primary" /> Expression playground
                  </span>
                  <span className="mt-1 flex-1 text-sm leading-relaxed text-muted-foreground">Type your own expression and drag it: expansion as area, slopes and the chain rule, equality everywhere.</span>
                </Link>
              </li>
            )}
          </ul>
        </section>
      ))}
      <section aria-labelledby="next-h" className="rounded-xl border border-dashed p-5">
        <h2 id="next-h" className="t-h3">Not built yet</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
          The architecture takes new experiments as data plus a simulation. These topics do not have a lab yet, so Slate explains them as lessons
          without live checking:{" "}
          {DOMAIN_IDS.flatMap((d) => DOMAINS[d].planned).slice(0, 18).join(", ")}.
        </p>
      </section>
    </main>
  );
}
