"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Dices, Loader2 } from "lucide-react";
import { Dot } from "@/components/Dot";
import { Lockup } from "@/components/Logo";
import { MathText, Tex } from "@/components/math/Tex";
import { TraceSceneView } from "@/components/trace/scenes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { StudentView } from "@/lib/class/store";
import { api } from "@/lib/client";
import { cn } from "@/lib/utils";
import { WorkPad } from "./WorkPad";

const pick = (xs: string[]) => xs[Math.floor(Math.random() * xs.length)];
const randomName = () => pick(["Quiet", "Swift", "Brave", "Clever", "Sunny", "Lucky", "Calm", "Bright", "Mighty", "Gentle"]) + " " + pick(["Otter", "Falcon", "Panda", "Fox", "Turtle", "Heron", "Tiger", "Koala", "Lynx", "Robin"]);

export function Frame({ children, name }: { children: React.ReactNode; name?: string | null }) {
  return (
    <div className="min-h-screen">
      <header className="field flex h-14 items-center justify-between px-4"><Lockup /><span className="truncate pl-4 text-sm font-medium">{name}</span></header>
      <main id="main" className="mx-auto w-full max-w-lg px-4 pb-16 pt-6">{children}</main>
    </div>
  );
}

/** Type the code from the board. */
export function CodeForm({ error }: { error?: string }) {
  const router = useRouter();
  const [code, setCode] = React.useState("");
  const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return (
    <form className="mt-10" onSubmit={(e) => { e.preventDefault(); if (clean.length === 6) router.push("/join/" + clean); }}>
      <h1 className="t-display">Join your class</h1>
      <label htmlFor="code" className="mt-3 block text-lg text-muted-foreground">Type the code on the board.</label>
      <Input id="code" value={code} onChange={(e) => setCode(e.target.value)} autoFocus autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={9} placeholder="ABC 234" className="figure mt-6 h-20 border-2 border-foreground bg-card text-center text-4xl font-extrabold uppercase tracking-[0.1em]" />
      {error && <p className="mt-3 text-sm text-destructive" role="alert">{error}</p>}
      <Button type="submit" variant="brand" className="mt-4 h-12 w-full text-base" disabled={clean.length !== 6}>Join</Button>
    </form>
  );
}

/** A student's phone, from nickname to result. Follows the teacher's board. */
export function StudentRoom({ code }: { code: string }) {
  const [view, setView] = React.useState<StudentView | null>(null);
  const [error, setError] = React.useState<{ message: string; gone: boolean } | null>(null);
  const id = React.useRef<string | null>(null);
  const turn = React.useRef(0);
  const show = React.useCallback((v: StudentView) => {
    // Once in, follow the warm-up itself: the code stops working when it ends.
    if (v.nickname) id.current = v.id;
    setView(v);
    setError(null);
  }, []);

  const done = view?.phase === "done";
  React.useEffect(() => {
    if (done) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      clearTimeout(timer);
      const t = turn.current;
      if (!document.hidden) {
        try {
          const v = await api<StudentView>("/api/join/" + (id.current ?? code));
          if (alive && t === turn.current) show(v);
        } catch (e: any) {
          if (!alive) return;
          setError({ message: e.message, gone: e.status === 404 });
          if (e.status === 404 || e.status === 429) return;
        }
      }
      // A little uneven, so thirty phones don't all ask at once.
      if (alive) timer = setTimeout(tick, 2200 + Math.random() * 900);
    };
    void tick();
    const back = () => { if (!document.hidden) void tick(); };
    document.addEventListener("visibilitychange", back);
    return () => {
      alive = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", back);
    };
  }, [code, done, show]);

  const post = async (json: unknown) => {
    turn.current++;
    const v = await api<StudentView>("/api/join/" + (id.current ?? code), { method: "POST", json });
    turn.current++;
    show(v);
  };

  if (error?.gone) return <Frame><CodeForm error={view ? "This warm-up has ended." : error.message} /></Frame>;
  if (!view) return <Frame><p className="mt-16 text-center text-muted-foreground" role="status">{error ? error.message : "Joining…"}</p></Frame>;
  if (!view.nickname) return <Frame><Nickname onJoin={(nickname) => post({ nickname })} /></Frame>;
  return (
    <Frame name={view.nickname}>
      {error && <p className="mb-4 rounded-lg bg-secondary px-3 py-2 text-sm" role="status">Connection lost. Your working is still here; trying again…</p>}
      <Stage key={view.phase === "answer" || view.phase === "reveal" ? "first" : "second"} view={view} onSend={(attempt) => post({ round: view.round, attempt })} />
    </Frame>
  );
}

function Nickname({ onJoin }: { onJoin: (name: string) => Promise<void> }) {
  const [name, setName] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  return (
    <form
      className="mt-10"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          await onJoin(name);
        } catch (err: any) {
          setError(err.message);
          setBusy(false);
        }
      }}
    >
      <h1 className="t-display">Choose a nickname</h1>
      <label htmlFor="nick" className="mt-3 block text-lg text-muted-foreground">Only your teacher can see it. Don&apos;t use your full name.</label>
      <div className="mt-5 flex gap-2">
        <Input id="nick" value={name} onChange={(e) => setName(e.target.value)} maxLength={24} autoComplete="off" autoFocus className="h-14 border-2 border-foreground bg-card text-xl" />
        <Button type="button" variant="outline" className="h-14 px-4" onClick={() => setName(randomName())} aria-label="Pick a nickname for me"><Dices className="h-5 w-5" /></Button>
      </div>
      {error && <p className="mt-3 text-sm text-destructive" role="alert">{error}</p>}
      <Button type="submit" variant="brand" className="mt-4 h-12 w-full text-base" disabled={!name.trim() || busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" />} Join</Button>
    </form>
  );
}

function Stage({ view, onSend }: { view: StudentView; onSend: (attempt: string) => Promise<void> }) {
  const [lines, setLines] = React.useState<string[]>(() => (view.sent ? view.sent.split("\n") : [""]));
  const [editing, setEditing] = React.useState(view.sent === null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const attempt = lines.map((l) => l.trim()).filter(Boolean).join("\n");

  const send = async (text: string) => {
    setBusy(true);
    setError(null);
    try {
      await onSend(text);
      setEditing(false);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const problem = <div className="overflow-x-auto text-3xl font-medium scroll-thin"><Tex>{view.latex}</Tex></div>;
  if (view.result) return <Result view={view} problem={problem} />;
  if (view.round === null) {
    return (
      <div className="space-y-6">
        {problem}
        <p className="rounded-2xl bg-secondary p-5 text-lg">{view.phase === "done" ? "That's it for today. Thanks for taking part." : "This round is closed. Look at the board: there's another one coming."}</p>
      </div>
    );
  }
  if (!editing) {
    return (
      <div className="space-y-6">
        {problem}
        <div className="py-8 text-center" role="status">
          <Dot shape={view.sent ? "whole" : "ring"} className="h-28 w-28 duration-500 animate-in zoom-in-50" />
          <p className="t-h1 mt-6">{view.sent ? "Sent" : "Sent: not sure yet"}</p>
          <p className="mx-auto mt-2 max-w-[17rem] text-lg text-muted-foreground">Look up at the board. Your teacher will reveal the answers soon.</p>
          <Button variant="outline" className="mt-5" onClick={() => setEditing(true)}>Change my answer</Button>
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-5">
      {view.round === 2 && <p className="text-muted-foreground">Same idea, new numbers. On your own this time.</p>}
      {problem}
      <WorkPad problem={view.problem} lines={lines} onChange={setLines} disabled={busy} />
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
      <div className="flex gap-3">
        <Button variant="outline" className="h-12 flex-1" disabled={busy} onClick={() => void send("")}>I&apos;m not sure</Button>
        <Button variant="brand" className="h-12 flex-[2] text-base" disabled={!attempt || busy} onClick={() => void send(attempt)}>{busy && <Loader2 className="h-4 w-4 animate-spin" />} Send</Button>
      </div>
    </div>
  );
}

const VERDICT = {
  correct: { text: "You got it", shape: "whole", cls: "text-success" },
  wrong: { text: "One step slipped", shape: "slip", cls: "text-rose" },
  open: { text: "Here's how it works", shape: "ring", cls: "text-foreground" },
} as const;

/** The student's own result, on their own screen. */
function Result({ view, problem }: { view: StudentView; problem: React.ReactNode }) {
  const r = view.result!;
  const v = r.kind === "correct" ? VERDICT.correct : r.kind === "mistake" || r.kind === "other" ? VERDICT.wrong : VERDICT.open;
  const wrong = v === VERDICT.wrong;
  return (
    <div className="space-y-5">
      {problem}
      <p className="t-h1 flex items-center gap-4 py-2" role="status"><Dot shape={r.kind === "unfinished" ? "half" : v.shape} className={cn("h-10 w-10", v.cls)} /> {r.kind === "unfinished" ? "Right so far. One more step to go" : v.text}</p>
      {wrong && r.wrongLatex && <div className="squared overflow-x-auto rounded-2xl px-4 py-4 text-2xl elev-1 scroll-thin"><Tex>{r.wrongLatex}</Tex></div>}
      {r.summary && <p className="text-lg leading-relaxed"><MathText>{r.summary}</MathText></p>}
      {wrong && r.scene && <TraceSceneView scene={r.scene} />}
      {r.kind !== "correct" && r.worked.length > 0 && (
        <ol className="space-y-3 rounded-2xl bg-card p-5 elev-1" aria-label="Worked solution">
          {r.worked.map((l, i) => (
            <li key={i}><span className="block overflow-x-auto text-lg scroll-thin"><Tex>{l.latex}</Tex></span>{l.why && <span className="text-sm text-muted-foreground"><MathText>{l.why}</MathText></span>}</li>
          ))}
        </ol>
      )}
      <p className="text-muted-foreground">{view.phase === "reveal" ? "Keep an eye on the board: there's another one coming." : view.phase === "done" ? "That's it for today. Thanks for taking part." : "Look up at the board to see how the class did."}</p>
    </div>
  );
}
