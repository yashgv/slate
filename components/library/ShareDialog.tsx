"use client";

import * as React from "react";
import { Check, Copy, Globe, Link2, Lock, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api, relativeTime } from "@/lib/client";
import { cn } from "@/lib/utils";

type Link_ = {
  id: string;
  token: string;
  mode: "unlisted" | "public";
  createdAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  views: number;
  active: boolean;
  path: string;
};

const EXPIRY = [
  { value: null, label: "Never" },
  { value: 1, label: "1 day" },
  { value: 7, label: "7 days" },
  { value: 30, label: "30 days" },
  { value: 90, label: "90 days" },
] as const;

/**
 * Share links for one lesson or collection. Each link is its own random
 * token: copy it, see how often it was opened, revoke it on its own. Private
 * until a link exists; revoking the last one makes it private again.
 */
export function ShareDialog({ base, onClose, onChange }: { base: string; onClose: () => void; onChange?: (active: boolean) => void }) {
  const [links, setLinks] = React.useState<Link_[] | null>(null);
  const [mode, setMode] = React.useState<"unlisted" | "public">("unlisted");
  const [expires, setExpires] = React.useState<number | null>(30);
  const [busy, setBusy] = React.useState(false);
  const [copied, setCopied] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const dialog = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    api<{ links: Link_[] }>(base + "/shares").then((r) => setLinks(r.links)).catch((e) => setError(e.message));
    dialog.current?.focus();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [base, onClose]);

  React.useEffect(() => {
    if (links) onChange?.(links.some((l) => l.active));
  }, [links, onChange]);

  const url = (l: Link_) => window.location.origin + l.path;

  async function copy(l: Link_) {
    await navigator.clipboard?.writeText(url(l)).catch(() => undefined);
    setCopied(l.id);
    setTimeout(() => setCopied(null), 1800);
  }

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ link: Link_; links: Link_[] }>(base + "/shares", { method: "POST", json: { mode, expiresInDays: expires } });
      setLinks(r.links);
      await copy(r.link);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function revoke(l: Link_) {
    if (!confirm("Turn this link off? Anyone using it loses access at once.")) return;
    try {
      await api("/api/shares/" + l.id, { method: "DELETE" });
      setLinks((ls) => ls?.map((x) => (x.id === l.id ? { ...x, active: false, revokedAt: new Date().toISOString() } : x)) ?? null);
    } catch (e: any) {
      setError(e.message);
    }
  }

  const active = (links ?? []).filter((l) => l.active);
  const inactive = (links ?? []).filter((l) => !l.active).slice(0, 5);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-foreground/30 p-4 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="share-h" className="w-full max-w-lg rounded-2xl bg-popover p-5 elev-2 outline-none">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="share-h" className="t-h2">Share</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {active.length ? "Viewers see the lesson, never your code, answers or history." : "Private: only you can see this until you create a link."}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-md p-1 text-muted-foreground hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <fieldset>
            <legend className="t-label text-muted-foreground">Who can open it</legend>
            <div className="mt-1.5 grid grid-cols-2 gap-1.5">
              {(["unlisted", "public"] as const).map((m) => (
                <button key={m} type="button" onClick={() => setMode(m)} aria-pressed={mode === m} className={cn("rounded-lg border px-2.5 py-2 text-left text-xs", mode === m ? "border-primary bg-accent" : "hover:bg-secondary")}>
                  <span className="flex items-center gap-1.5 font-medium">{m === "unlisted" ? <Link2 className="h-3.5 w-3.5" /> : <Globe className="h-3.5 w-3.5" />} {m === "unlisted" ? "Anyone with the link" : "Public"}</span>
                  <span className="mt-0.5 block text-muted-foreground">{m === "unlisted" ? "Not listed anywhere" : "May appear in search"}</span>
                </button>
              ))}
            </div>
          </fieldset>
          <label className="block">
            <span className="t-label text-muted-foreground">Link expires</span>
            <select value={String(expires)} onChange={(e) => setExpires(e.target.value === "null" ? null : Number(e.target.value))} className="mt-1.5 h-10 w-full rounded-lg border bg-background px-2 text-sm">
              {EXPIRY.map((x) => (
                <option key={String(x.value)} value={String(x.value)}>
                  {x.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <Button className="mt-3 w-full" variant="brand" onClick={() => void create()} disabled={busy}>
          <Link2 className="h-4 w-4" /> Create link and copy
        </Button>

        {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}

        {active.length > 0 && (
          <ul className="mt-5 space-y-2" aria-label="Active links">
            {active.map((l) => (
              <li key={l.id} className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
                {l.mode === "public" ? <Globe className="h-3.5 w-3.5 shrink-0 text-primary" /> : <Link2 className="h-3.5 w-3.5 shrink-0 text-primary" />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-mono text-xs">{l.path}</span>
                  <span className="text-[11px] text-muted-foreground">
                    {l.views} view{l.views === 1 ? "" : "s"} · {l.expiresAt ? "expires " + new Date(l.expiresAt).toLocaleDateString() : "no expiry"}
                  </span>
                </span>
                <Button size="sm" variant="ghost" onClick={() => void copy(l)} aria-label="Copy link">
                  {copied === l.id ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
                </Button>
                <Button size="sm" variant="ghost" className="text-destructive" onClick={() => void revoke(l)}>
                  Revoke
                </Button>
              </li>
            ))}
          </ul>
        )}
        {inactive.length > 0 && (
          <details className="mt-3 text-xs text-muted-foreground">
            <summary className="cursor-pointer">Old links ({inactive.length})</summary>
            <ul className="mt-2 space-y-1">
              {inactive.map((l) => (
                <li key={l.id} className="flex items-center gap-2">
                  <Lock className="h-3 w-3" /> <span className="font-mono">{l.path.slice(0, 14)}…</span> {l.revokedAt ? "revoked " + relativeTime(l.revokedAt) : "expired"}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </div>
  );
}
