"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FolderHeart, Plus } from "lucide-react";
import { PageHeader } from "@/components/dashboard/Shell";
import { Button } from "@/components/ui/button";
import { api, relativeTime } from "@/lib/client";
import type { Collection } from "@/lib/library";

/** Collections: named, ordered sets of lessons, traces and labs, to revisit or share as one link. */
export default function CollectionsPage() {
  const router = useRouter();
  const [list, setList] = React.useState<Collection[] | null>(null);
  const [name, setName] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    api<{ collections: Collection[] }>("/api/collections").then((r) => setList(r.collections)).catch((e) => setError(e.message));
  }, []);

  async function create() {
    if (!name.trim()) return;
    try {
      const { collection } = await api<{ collection: Collection }>("/api/collections", { method: "POST", json: { name } });
      router.push("/app/collections/" + collection.id);
    } catch (e: any) {
      setError(e.message);
    }
  }

  return (
    <main id="main" className="mx-auto w-full max-w-5xl space-y-8 px-4 pb-20 pt-8 sm:px-8 lg:pt-12">
      <PageHeader title="Collections" description="Group lessons, traces and labs: a revision set, a unit for a class, a path through a topic. Private until you share one." />
      <form
        className="flex max-w-lg gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
      >
        <label htmlFor="collection-name" className="sr-only">Collection name</label>
        <input id="collection-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="e.g. Calculus revision" className="h-10 min-w-0 flex-1 rounded-lg border bg-card px-3 text-sm" />
        <Button type="submit" variant="brand" disabled={!name.trim()}>
          <Plus className="h-4 w-4" /> Create
        </Button>
      </form>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {list && list.length === 0 && (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          No collections yet. Create one here, or use <span className="font-medium text-foreground">Save to collection</span> on any lesson or lab.
        </p>
      )}
      {list && list.length > 0 && (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((c) => (
            <li key={c.id}>
              <Link href={"/app/collections/" + c.id} className="flex h-full flex-col rounded-xl bg-card p-4 elev-1 transition-shadow hover:elev-2">
                <FolderHeart className="h-5 w-5 text-primary" />
                <span className="mt-2 font-medium">{c.name}</span>
                {c.description && <span className="mt-1 line-clamp-2 text-sm text-muted-foreground">{c.description}</span>}
                <span className="mt-3 text-xs text-muted-foreground">
                  {c.items.length} item{c.items.length === 1 ? "" : "s"} · updated {relativeTime(c.updatedAt)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
