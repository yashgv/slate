"use client";

import * as React from "react";
import Link from "next/link";
import { Inbox, PlayCircle } from "lucide-react";
import { PageHeader } from "@/components/dashboard/Shell";
import { api, relativeTime } from "@/lib/client";
import type { ViewRow } from "@/lib/library";

/**
 * Shared with me: lessons other people shared that you opened. Nothing is
 * pushed to you; a link someone revokes or lets expire drops off this list.
 */
export default function SharedPage() {
  const [rows, setRows] = React.useState<ViewRow[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    api<{ shared: ViewRow[] }>("/api/library").then((r) => setRows(r.shared)).catch((e) => setError(e.message));
  }, []);
  return (
    <main id="main" className="mx-auto w-full max-w-4xl space-y-6 px-4 pb-20 pt-8 sm:px-8 lg:pt-12">
      <PageHeader title="Shared with me" description="Lessons people shared with you, once you have opened their link. Revoked and expired links disappear from here." />
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {rows && rows.length === 0 && (
        <div className="rounded-xl border border-dashed p-10 text-center">
          <Inbox className="mx-auto h-6 w-6 text-muted-foreground" />
          <p className="mt-3 text-sm text-muted-foreground">Nothing yet. When someone sends you a Slate link and you open it, it is kept here.</p>
        </div>
      )}
      {rows && rows.length > 0 && (
        <ul className="space-y-2">
          {rows.map((v) => (
            <li key={v.type + v.id}>
              <Link href={(v.type === "collection" ? "/c/" : "/l/") + v.token} className="flex items-center gap-3 rounded-xl bg-card px-4 py-3 elev-1 transition-shadow hover:elev-2">
                <PlayCircle className="h-4 w-4 shrink-0 text-primary" />
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{v.title || "Shared lesson"}</span>
                <span className="text-xs text-muted-foreground">opened {relativeTime(v.viewedAt)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
