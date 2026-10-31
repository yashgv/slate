import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { Lockup } from "@/components/Logo";
import { SharedTrace } from "@/components/trace/SharedTrace";
import { Button } from "@/components/ui/button";
import { describe } from "@/lib/trace/describe";
import * as traces from "@/lib/trace/store";
import { sharedView } from "@/lib/trace/view";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ token: string }> };

async function load(token: string) {
  const t = await traces.byToken(token);
  return t ? sharedView(t) : null;
}

/** Search engines may index public explanations only; unlisted ones say noindex. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;
  const v = await load(token);
  if (!v) return { title: "Link not available", robots: { index: false } };
  const { title, description } = describe(v.diagnosis);
  const base = process.env.SITE_URL?.replace(/\/+$/, "");
  return {
    title,
    description,
    robots: v.mode === "public" ? { index: true, follow: true } : { index: false, follow: false },
    alternates: base && v.mode === "public" ? { canonical: base + "/s/" + token } : undefined,
    openGraph: { title, description, type: "article" },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function SharedPage({ params }: Props) {
  const { token } = await params;
  const v = await load(token);
  if (!v) notFound();
  const { topic } = describe(v.diagnosis);
  return (
    <div className="min-h-screen">
      <header className="border-b border-border bg-background/70 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-3xl items-center gap-3 px-4 sm:px-6">
          <Link href="/" aria-label="Slate home"><Lockup uid="share" /></Link>
          <span className="text-border" aria-hidden="true">/</span>
          <span className="truncate text-sm text-muted-foreground">{topic}</span>
          <Button asChild size="sm" variant="ghost" className="ml-auto"><Link href="/app">Check your own working</Link></Button>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-3xl px-4 pb-20 pt-8 sm:px-6">
        {v.attempt && (
          <p className="mb-4 text-sm text-muted-foreground">Shared with the original working, so you can see exactly where it went wrong.</p>
        )}
        <SharedTrace view={v} />
        <aside className="mt-12 rounded-2xl border border-border bg-card/60 p-6 text-center">
          <p className="font-display text-2xl">Stuck on something else?</p>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">Show Slate a problem and your working. It finds the exact step where it breaks and checks every step it can.</p>
          <Button asChild variant="brand" className="mt-5"><Link href="/app">Try Slate Trace <ArrowRight className="h-4 w-4" /></Link></Button>
        </aside>
      </main>
    </div>
  );
}
