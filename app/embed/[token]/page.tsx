import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SharedTrace } from "@/components/trace/SharedTrace";
import * as traces from "@/lib/trace/store";
import { sharedView } from "@/lib/trace/view";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Slate explanation", robots: { index: false, follow: false } };

/**
 * An explanation for other sites to frame (next.config.mjs lets only /embed
 * be framed). Same content as the share page, no chrome, a link back.
 */
export default async function Embed({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const t = await traces.byToken(token);
  if (!t) notFound();
  return (
    <main className="p-4">
      <SharedTrace view={sharedView(t)} embed />
      <p className="mt-6 text-center text-xs text-muted-foreground">
        <a href={"/s/" + token} target="_blank" rel="noopener" className="underline underline-offset-4 hover:text-foreground">Open in Slate</a>
      </p>
    </main>
  );
}
