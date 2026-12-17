"use client";

import * as React from "react";
import Link from "next/link";
import { Eye, Film, Play, Search, Shuffle } from "lucide-react";
import { Placeholder } from "@/components/dashboard/LessonCard";
import { RemixButton } from "@/components/gallery/RemixButton";
import { formatTime, trackEvent } from "@/lib/client";
import type { GalleryItem, GallerySort } from "@/lib/gallery";
import { cn } from "@/lib/utils";

type DomainTab = { id: string; name: string; count: number };

const thumbUrl = (i: GalleryItem) =>
  i.thumb ? "/api/lessons/" + i.lessonId + "/files/" + encodeURIComponent(i.thumb) + "?share=" + i.token : null;

/** Search, filter and browse public lessons. The first page arrives rendered from the server. */
export function GalleryGrid({ initial, domains }: { initial: GalleryItem[]; domains: DomainTab[] }) {
  const [items, setItems] = React.useState(initial);
  const [q, setQ] = React.useState("");
  const [domain, setDomain] = React.useState<string | null>(null);
  const [sort, setSort] = React.useState<GallerySort>("popular");
  const [loading, setLoading] = React.useState(false);
  const first = React.useRef(true);

  React.useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      setLoading(true);
      const qs = new URLSearchParams({ sort });
      if (q.trim()) qs.set("q", q.trim());
      if (domain) qs.set("domain", domain);
      try {
        const r = await fetch("/api/gallery?" + qs, { signal: ctl.signal });
        const j = (await r.json()) as { items: GalleryItem[] };
        setItems(j.items ?? []);
        if (q.trim()) trackEvent("gallery_searched", { results: j.items?.length ?? 0 });
      } catch {
        /* aborted or offline: keep what is shown */
      } finally {
        setLoading(false);
      }
    }, 250);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [q, domain, sort]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <label className="relative flex-1">
          <span className="sr-only">Search public lessons</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search: chain rule, gradient descent, binary search…"
            className="h-10 w-full rounded-xl border border-input bg-card/60 pl-9 pr-3 text-sm outline-none transition-colors placeholder:text-muted-foreground focus:border-primary/60 focus:ring-2 focus:ring-ring/40"
          />
        </label>
        <div className="flex gap-1 rounded-xl border border-border bg-card/60 p-1 text-xs" role="group" aria-label="Sort">
          {(["popular", "new"] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSort(s)}
              aria-pressed={sort === s}
              className={cn("rounded-lg px-3 py-1.5 capitalize transition-colors", sort === s ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground")}
            >
              {s === "new" ? "Newest" : "Popular"}
            </button>
          ))}
        </div>
      </div>

      {domains.length > 1 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Domain">
          <Chip active={!domain} onClick={() => setDomain(null)}>All</Chip>
          {domains.map((d) => (
            <Chip key={d.id} active={domain === d.id} onClick={() => setDomain(domain === d.id ? null : d.id)}>
              {d.name} <span className="text-muted-foreground">{d.count}</span>
            </Chip>
          ))}
        </div>
      )}

      <div aria-live="polite" aria-busy={loading} className={cn("transition-opacity", loading && "opacity-60")}>
        {items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border p-10 text-center">
            <p className="font-display text-xl">{q ? "Nothing public matches that yet." : "No public lessons yet."}</p>
            <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
              Make the first one: create a lesson, then share it with a public link and it appears here for everyone.
            </p>
            <Link href={q ? "/app?q=" + encodeURIComponent(q) : "/app"} className="mt-5 inline-flex h-9 items-center rounded-md bg-brand px-4 text-sm font-semibold text-primary-foreground">
              {q ? "Explain “" + q.slice(0, 40) + "”" : "Create a lesson"}
            </Link>
          </div>
        ) : (
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((i) => (
              <li key={i.token}>
                <GalleryCard item={i} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "rounded-full border px-3 py-1 text-xs transition-colors",
        active ? "border-primary/60 bg-primary/10 text-foreground" : "border-border text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

export function GalleryCard({ item: i }: { item: GalleryItem }) {
  const thumb = thumbUrl(i);
  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-card/60 transition-all hover:-translate-y-0.5 hover:bg-card hover:shadow-[0_20px_50px_-24px_rgba(0,0,0,0.9)]">
      <Link href={"/l/" + i.token} className="relative block aspect-video overflow-hidden bg-[#0f141a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={"Watch " + i.title}>
        {thumb ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumb} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
        ) : (
          <Placeholder seed={i.lessonId} />
        )}
        <span className="absolute left-2.5 top-2.5 rounded-full bg-background/80 px-2 py-0.5 text-[11px] backdrop-blur">{i.domainName}</span>
        {i.hasVideo ? (
          <span className="absolute inset-0 flex items-center justify-center opacity-0 transition-opacity group-hover:opacity-100">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-black/60 backdrop-blur"><Play className="h-5 w-5 fill-white text-white" /></span>
          </span>
        ) : (
          <span className="absolute bottom-2.5 left-2.5 rounded-md bg-black/70 px-1.5 py-0.5 text-[11px] text-white">Storyboard</span>
        )}
        {i.duration != null && (
          <span className="figure absolute bottom-2.5 right-2.5 rounded-md bg-black/70 px-1.5 py-0.5 text-[11px] text-white">{formatTime(i.duration)}</span>
        )}
      </Link>
      <div className="flex flex-1 flex-col p-4">
        <Link href={"/l/" + i.token} className="line-clamp-2 font-medium leading-snug hover:underline">{i.title}</Link>
        {i.insight && <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground">{i.insight}</p>}
        {i.remixOf && (
          <p className="mt-1.5 text-[11px] text-muted-foreground">
            Remix of <Link href={"/l/" + i.remixOf.token} className="underline-offset-2 hover:underline">{i.remixOf.title}</Link>
          </p>
        )}
        <div className="mt-auto flex items-center gap-3 pt-3 text-[11px] text-muted-foreground">
          <span className="flex items-center gap-1"><Film className="h-3 w-3" /> {i.scenes}</span>
          <span className="flex items-center gap-1"><Eye className="h-3 w-3" /> {i.views}</span>
          <span className="flex items-center gap-1"><Shuffle className="h-3 w-3" /> {i.remixes}</span>
          <span className="ml-auto"><RemixButton token={i.token} /></span>
        </div>
      </div>
    </article>
  );
}
