"use client";

import * as React from "react";
import { Download, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Export, delete, and the analytics switch. Each does exactly what it says. */
export function PrivacyControls() {
  const [optOut, setOptOut] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const [done, setDone] = React.useState<string | null>(null);
  React.useEffect(() => setOptOut(document.cookie.includes("slate_analytics=off")), []);

  const toggle = (off: boolean) => {
    document.cookie = "slate_analytics=" + (off ? "off" : "on") + "; path=/; max-age=" + 60 * 60 * 24 * 400 + "; samesite=lax";
    setOptOut(off);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/50 p-4">
        <div>
          <p className="text-sm font-medium">Product analytics</p>
          <p className="text-xs text-muted-foreground">Counts of what happened, never what you wrote.</p>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={!optOut} onChange={(e) => toggle(!e.target.checked)} className="h-4 w-4 accent-sky-300" />
          {optOut ? "Off" : "On"}
        </label>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/50 p-4">
        <div>
          <p className="text-sm font-medium">Export everything</p>
          <p className="text-xs text-muted-foreground">Your traces and lessons as one JSON file.</p>
        </div>
        <Button asChild variant="outline" size="sm"><a href="/api/me" download><Download className="h-3.5 w-3.5" /> Download</a></Button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/[0.04] p-4">
        <div>
          <p className="text-sm font-medium">Delete everything</p>
          <p className="text-xs text-muted-foreground">Every trace and lesson made in this browser. Shared links stop working. This can't be undone.</p>
        </div>
        <Button
          variant="outline" size="sm" className="border-destructive/40 text-destructive hover:bg-destructive/10" disabled={deleting}
          onClick={async () => {
            if (!confirm("Delete every trace and lesson made in this browser? This cannot be undone.")) return;
            setDeleting(true);
            const res = await fetch("/api/me", { method: "DELETE" }).catch(() => null);
            setDeleting(false);
            setDone(res?.ok ? "Everything was deleted." : "Couldn't delete. Try again.");
          }}
        >
          {deleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />} Delete
        </Button>
      </div>
      {done && <p className="text-sm text-muted-foreground" role="status">{done}</p>}
    </div>
  );
}
