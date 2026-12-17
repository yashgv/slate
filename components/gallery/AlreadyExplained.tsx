"use client";

import * as React from "react";
import Link from "next/link";
import { Play, Sparkles } from "lucide-react";
import { RemixButton } from "@/components/gallery/RemixButton";
import { formatTime, trackEvent } from "@/lib/client";
import type { GalleryItem } from "@/lib/gallery";

/**
 * While someone types a request, show public lessons that already explain it:
 * watching one is instant, and every reuse saves a render and its model calls.
 */
export function AlreadyExplained({ prompt }: { prompt: string }) {
  const [items, setItems] = React.useState<GalleryItem[]>([]);
  const q = prompt.trim();

  React.useEffect(() => {
    if (q.length < 8) {
      setItems([]);
      return;
    }
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const r = await fetch("/api/gallery?mode=related&q=" + encodeURIComponent(q.slice(0, 300)), { signal: ctl.signal });
        if (r.ok) setItems(((await r.json()) as { items: GalleryItem[] }).items ?? []);
      } catch {
        /* aborted or offline */
      }
    }, 450);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [q]);

  if (!items.length) return null;
  return (
    <aside aria-label="Already explained" className="mt-3 rounded-xl border border-primary/30 bg-primary/5 p-3">
      <p className="flex items-center gap-1.5 text-xs font-medium text-foreground">
        <Sparkles className="h-3.5 w-3.5 text-primary" /> Already explained: watch now, no waiting
      </p>
      <ul className="mt-2 space-y-1.5">
        {items.map((i) => (
          <li key={i.token} className="flex items-center gap-2 text-sm">
            <Link
              href={"/l/" + i.token}
              onClick={() => trackEvent("gallery_reused")}
              className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1.5 py-1 hover:bg-secondary/60"
            >
              <Play className="h-3.5 w-3.5 shrink-0 fill-current text-primary" />
              <span className="truncate">{i.title}</span>
              <span className="shrink-0 text-[11px] text-muted-foreground">
                {i.domainName}
                {i.duration != null && " · " + formatTime(i.duration)}
              </span>
            </Link>
            <RemixButton token={i.token} variant="ghost" />
          </li>
        ))}
      </ul>
    </aside>
  );
}
