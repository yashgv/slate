"use client";

import * as React from "react";
import { Check, FolderPlus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client";
import type { Collection } from "@/lib/library";

type Item = { type: "lesson" | "trace" | "lab"; id: string };

/** A small menu: put this item in one of your collections, or a new one. */
export function AddToCollection({ item }: { item: Item }) {
  const [open, setOpen] = React.useState(false);
  const [list, setList] = React.useState<Collection[] | null>(null);
  const [name, setName] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!open) return;
    api<{ collections: Collection[] }>("/api/collections").then((r) => setList(r.collections)).catch((e) => setError(e.message));
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const has = (c: Collection) => c.items.some((i) => i.type === item.type && i.id === item.id);

  async function toggle(c: Collection) {
    setError(null);
    try {
      const r = await api<{ collection: Collection }>("/api/collections/" + c.id + "/items", { method: has(c) ? "DELETE" : "POST", json: item });
      setList((l) => l?.map((x) => (x.id === c.id ? r.collection : x)) ?? null);
    } catch (e: any) {
      setError(e.message);
    }
  }

  async function create() {
    if (!name.trim()) return;
    setError(null);
    try {
      const { collection } = await api<{ collection: Collection }>("/api/collections", { method: "POST", json: { name } });
      const r = await api<{ collection: Collection }>("/api/collections/" + collection.id + "/items", { method: "POST", json: item });
      setList((l) => [r.collection, ...(l ?? [])]);
      setName("");
    } catch (e: any) {
      setError(e.message);
    }
  }

  return (
    <div className="relative" ref={ref}>
      <Button variant="outline" size="sm" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="dialog">
        <FolderPlus className="h-3.5 w-3.5" /> Save to collection
      </Button>
      {open && (
        <div role="dialog" aria-label="Save to a collection" className="absolute right-0 z-40 mt-2 w-72 rounded-xl bg-popover p-3 elev-2">
          {!list && !error && <p className="text-sm text-muted-foreground">Loading…</p>}
          {list && list.length === 0 && <p className="text-sm text-muted-foreground">No collections yet. Name one below.</p>}
          {list && list.length > 0 && (
            <ul className="max-h-56 space-y-0.5 overflow-y-auto scroll-thin">
              {list.map((c) => (
                <li key={c.id}>
                  <button type="button" onClick={() => void toggle(c)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-secondary" aria-pressed={has(c)}>
                    <span className="grid h-4 w-4 place-items-center rounded border">{has(c) && <Check className="h-3 w-3 text-primary" />}</span>
                    <span className="min-w-0 flex-1 truncate">{c.name}</span>
                    <span className="text-xs text-muted-foreground">{c.items.length}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <form
            className="mt-2 flex gap-1.5 border-t pt-2"
            onSubmit={(e) => {
              e.preventDefault();
              void create();
            }}
          >
            <label htmlFor="new-collection" className="sr-only">New collection name</label>
            <input id="new-collection" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="New collection" className="h-8 min-w-0 flex-1 rounded-md border bg-background px-2 text-sm" />
            <Button type="submit" size="sm" variant="secondary" disabled={!name.trim()} aria-label="Create collection">
              <Plus className="h-3.5 w-3.5" />
            </Button>
          </form>
          {error && <p role="alert" className="mt-2 text-xs text-destructive">{error}</p>}
        </div>
      )}
    </div>
  );
}
