"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Board } from "@/components/class/Board";
import type { BoardState } from "@/lib/class/model";
import { api } from "@/lib/client";

/** The teacher's live board: polls while students are answering, and moves the class along. */
export function HostRoom({ id }: { id: string }) {
  const [state, setState] = React.useState<BoardState | null>(null);
  const [error, setError] = React.useState<{ message: string; gone: boolean } | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [origin, setOrigin] = React.useState<string | null>(null);
  React.useEffect(() => setOrigin(window.location.origin), []);
  // Bumped by every move, so a poll that left before it cannot put the old phase back.
  const turn = React.useRef(0);
  const live = !state || state.phase === "answer" || state.phase === "retry";

  React.useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      const t = turn.current;
      try {
        const next = await api<BoardState>("/api/warmups/" + id);
        if (!alive) return;
        if (t === turn.current) setState(next);
        setError(null);
      } catch (e: any) {
        if (!alive) return;
        setError({ message: e.message, gone: e.status === 404 });
        if (e.status === 404) return;
      }
      if (live) timer = setTimeout(tick, 1500);
    };
    void tick();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [id, live]);

  const next = React.useCallback(async () => {
    if (!state || busy) return;
    setBusy(true);
    turn.current++;
    try {
      const after = await api<BoardState>("/api/warmups/" + id, { method: "PATCH", json: { from: state.phase } });
      turn.current++;
      setState(after);
      setError(null);
    } catch (e: any) {
      setError({ message: e.message, gone: false });
    } finally {
      setBusy(false);
    }
  }, [id, state, busy]);

  if (!state) {
    return (
      <main id="main" className="grid min-h-screen place-items-center px-6 text-center">
        <div>
          <p className="text-lg" role="status">{error?.gone ? "This warm-up isn't here. It may have been deleted, or it belongs to another account." : error ? "Can't reach Slate. Trying again…" : "Opening the board…"}</p>
          {error?.gone && <Button asChild variant="outline" className="mt-5"><Link href="/app/teach">Back to my classes</Link></Button>}
        </div>
      </main>
    );
  }
  return (
    <Board
      state={state} title="Warm-up" joinBase={origin ? origin + "/join" : null} onNext={next} busy={busy}
      notice={error ? "Connection problem: " + error.message + " Trying again…" : null}
      exit={{ href: "/app/teach", label: "Leave" }}
      finale={<><Button asChild variant="brand" size="lg"><Link href="/app/teach">Done for today</Link></Button><Button asChild variant="outline" size="lg"><Link href={"/app/teach/report/" + id}>Private report</Link></Button></>}
    />
  );
}
