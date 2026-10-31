"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowDown, ArrowLeft, ArrowUp, FlaskConical, PlayCircle, ScanSearch, Share2, Trash2, X } from "lucide-react";
import { ShareDialog } from "@/components/library/ShareDialog";
import { Button } from "@/components/ui/button";
import { api, useLessons } from "@/lib/client";
import { labById } from "@/lib/labs";
import type { Collection } from "@/lib/library";

type Item = Collection["items"][number];

/** One collection: rename, describe, reorder, remove, share as one link. */
export default function CollectionPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [c, setC] = React.useState<Collection | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [sharing, setSharing] = React.useState(false);
  const { lessons } = useLessons(500);
  React.useEffect(() => {
    api<{ collection: Collection }>("/api/collections/" + id).then((r) => setC(r.collection)).catch((e) => setError(e.message));
  }, [id]);

  const title = (it: Item) => {
    if (it.type === "lab") return labById(it.id)?.title ?? "Lab";
    if (it.type === "lesson") return lessons?.find((l) => l.id === it.id)?.title ?? "Lesson";
    return "Trace";
  };
  const href = (it: Item) => (it.type === "lab" ? "/app/lab/" + it.id : it.type === "lesson" ? "/lesson/" + it.id : "/trace/" + it.id);
  const Icon = (it: Item) => (it.type === "lab" ? FlaskConical : it.type === "lesson" ? PlayCircle : ScanSearch);

  async function save(patch: { name?: string; description?: string }) {
    try {
      setC((await api<{ collection: Collection }>("/api/collections/" + id, { method: "PATCH", json: patch })).collection);
    } catch (e: any) {
      setError(e.message);
    }
  }
  async function move(i: number, d: -1 | 1) {
    if (!c) return;
    const order = [...c.items];
    const j = i + d;
    if (j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j], order[i]];
    setC({ ...c, items: order });
    await api("/api/collections/" + id + "/items", { method: "PUT", json: { order: order.map(({ type, id: itemId }) => ({ type, id: itemId })) } }).catch((e) => setError(e.message));
  }
  async function remove(it: Item) {
    try {
      setC((await api<{ collection: Collection }>("/api/collections/" + id + "/items", { method: "DELETE", json: { type: it.type, id: it.id } })).collection);
    } catch (e: any) {
      setError(e.message);
    }
  }
  async function destroy() {
    if (!confirm("Delete this collection? Its lessons and labs are not deleted; its share links stop working.")) return;
    await api("/api/collections/" + id, { method: "DELETE" });
    router.push("/app/collections");
  }

  if (error && !c) return <main id="main" className="mx-auto max-w-md px-6 py-24 text-center text-sm text-muted-foreground">{error}</main>;
  if (!c) return <main id="main" className="mx-auto max-w-4xl px-6 py-10"><div className="h-40 shimmer rounded-xl bg-card" aria-busy="true" /></main>;

  return (
    <main id="main" className="mx-auto w-full max-w-4xl space-y-6 px-4 pb-20 pt-8 sm:px-8 lg:pt-12">
      <Link href="/app/collections" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-3.5 w-3.5" /> Collections
      </Link>
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1 space-y-2">
          <label htmlFor="c-name" className="sr-only">Name</label>
          <input id="c-name" defaultValue={c.name} onBlur={(e) => e.target.value.trim() && e.target.value !== c.name && void save({ name: e.target.value })} maxLength={120} className="t-h1 w-full rounded-md bg-transparent outline-none focus-visible:ring-2 focus-visible:ring-ring" />
          <label htmlFor="c-desc" className="sr-only">Description</label>
          <textarea id="c-desc" defaultValue={c.description} onBlur={(e) => e.target.value !== c.description && void save({ description: e.target.value })} maxLength={1000} rows={2} placeholder="What this collection is for (optional)" className="w-full resize-none rounded-md bg-transparent text-[15px] text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring" />
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => setSharing(true)}><Share2 className="h-3.5 w-3.5" /> Share</Button>
          <Button variant="ghost" size="sm" className="text-destructive" onClick={() => void destroy()} aria-label="Delete collection"><Trash2 className="h-3.5 w-3.5" /></Button>
        </div>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {c.items.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">Empty. Open a lesson or a lab and choose Save to collection.</p>
      ) : (
        <ol className="space-y-2">
          {c.items.map((it, i) => {
            const I = Icon(it);
            return (
              <li key={it.type + it.id} className="flex items-center gap-3 rounded-xl bg-card px-4 py-3 elev-1">
                <span className="figure w-5 text-sm text-muted-foreground">{i + 1}</span>
                <I className="h-4 w-4 shrink-0 text-primary" />
                <Link href={href(it)} className="min-w-0 flex-1 truncate text-sm font-medium hover:underline">{title(it)}</Link>
                <span className="text-xs text-muted-foreground">{it.type}</span>
                <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => void move(i, -1)} disabled={i === 0} aria-label="Move up"><ArrowUp className="h-3.5 w-3.5" /></Button>
                <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => void move(i, 1)} disabled={i === c.items.length - 1} aria-label="Move down"><ArrowDown className="h-3.5 w-3.5" /></Button>
                <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => void remove(it)} aria-label={"Remove " + title(it)}><X className="h-3.5 w-3.5" /></Button>
              </li>
            );
          })}
        </ol>
      )}
      {sharing && <ShareDialog base={"/api/collections/" + id} onClose={() => setSharing(false)} />}
    </main>
  );
}
