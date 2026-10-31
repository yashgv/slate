"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Clapperboard, Copy, Globe, Link2, Loader2, Lock, Plus, RefreshCw, Sparkles, Trash2 } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { TraceView } from "@/components/trace/TraceView";
import { Button } from "@/components/ui/button";
import { api, trackEvent } from "@/lib/client";
import { applyClarification } from "@/lib/trace/clarify";
import type { PracticeResult } from "@/lib/trace/engine";
import type { TraceView as TraceData } from "@/lib/trace/view";
import { cn } from "@/lib/utils";

export function TraceWorkspace({ id }: { id: string }) {
  const router = useRouter();
  const [t, setT] = React.useState<TraceData | null>(null);
  const [error, setError] = React.useState<{ message: string; status: number } | null>(null);
  const [acting, setActing] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  React.useEffect(() => {
    api<TraceData>("/api/traces/" + id)
      .then((x) => {
        setT(x);
        if (x.diagnosis.scene) trackEvent("interactive_shown", { scene: x.diagnosis.scene.kind });
      })
      .catch((e) => setError({ message: e.message, status: e.status ?? 0 }));
  }, [id]);

  async function act<T>(name: string, fn: () => Promise<T>) {
    setActing(name);
    setNotice(null);
    try {
      return await fn();
    } catch (e: any) {
      setNotice(e.message);
      return null;
    } finally {
      setActing(null);
    }
  }

  if (error) {
    return (
      <Shell>
        <div className="mx-auto max-w-md py-24 text-center">
          <p className="font-display text-2xl">{error.status === 404 ? "This trace isn't here." : "Couldn't load this trace."}</p>
          <p className="mt-2 text-sm text-muted-foreground">{error.status === 404 ? "It may have been deleted, or it was made in another browser." : error.message}</p>
          <Button asChild variant="brand" className="mt-6"><Link href="/app">Check something else</Link></Button>
        </div>
      </Shell>
    );
  }
  if (!t) {
    return (
      <Shell>
        <div className="mx-auto max-w-3xl space-y-3 p-6" aria-busy="true" aria-label="Loading">
          {[70, 100, 85, 60].map((w, i) => <div key={i} className="shimmer h-14 rounded-xl border bg-card/40" style={{ width: w + "%" }} />)}
        </div>
      </Shell>
    );
  }

  const d = t.diagnosis;
  const clarify = async (text: string) => {
    const option = d.clarification?.options.find((o) => o.text === text);
    if (!option) return;
    const next = applyClarification({ problem: t.input.problem, attempt: t.input.attempt }, option);
    await act("clarify", async () => {
      const created = await api<TraceData>("/api/traces", { method: "POST", json: { ...t.input, ...next } });
      router.push("/trace/" + created.id);
    });
  };
  const check = async (index: number, answer: string, hints: number) => {
    const r = await api<{ result: PracticeResult; trace: TraceData }>("/api/traces/" + id + "/practice", { method: "POST", json: { index, answer, hints } });
    setT(r.trace);
    return { result: r.result, answerLatex: r.trace.practice[index]?.answerLatex };
  };
  const unreadable = d.steps.some((s) => s.verdict === "unreadable") || (d.status === "needs-clarification" && !d.clarification);

  return (
    <Shell title={d.objective?.title ?? "Trace"}>
      <main id="main" className="mx-auto w-full max-w-3xl px-4 pb-24 pt-6 sm:px-6">
        {notice && <p className="mb-4 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">{notice}</p>}
        {t.input.confusing && (
          <p className="mb-4 text-sm text-muted-foreground">You said this part confuses you: <span className="text-foreground/85">“{t.input.confusing}”</span></p>
        )}
        <TraceView
          diagnosis={d}
          mode="owner"
          practice={t.practice.map((p) => ({ index: p.index, prompt: p.prompt, latex: p.latex, hints: p.hints, attempts: p.attempts, solved: p.solved, answerLatex: p.answerLatex }))}
          onCheck={check}
          onAnother={() => act("another", async () => setT((await api<{ trace: TraceData }>("/api/traces/" + id + "/practice", { method: "PUT", json: { action: "another" } })).trace)).then(() => undefined)}
          onReveal={(index) => act("reveal", async () => setT((await api<{ trace: TraceData }>("/api/traces/" + id + "/practice", { method: "PUT", json: { action: "reveal", index } })).trace)).then(() => undefined)}
          onClarify={(text) => void clarify(text)}
          onDepth={(depth) => trackEvent("explanation_mode", { depth })}
          actions={
            d.objective && (
              <Button
                variant="outline" size="sm" disabled={acting === "lesson"}
                onClick={() => void act("lesson", async () => {
                  const r = await api<{ id: string }>("/api/traces/" + id + "/lesson", { method: "POST" });
                  router.push("/lesson/" + r.id);
                })}
              >
                {acting === "lesson" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Clapperboard className="h-3.5 w-3.5" />}
                {t.lessonId ? "Open the animated lesson" : "Make an animated lesson on this"}
              </Button>
            )
          }
        />

        {unreadable && (
          <div className="mt-6 rounded-xl border border-border bg-card/50 p-4 text-sm">
            <p className="font-medium">Slate couldn't read part of this.</p>
            <p className="mt-1 text-muted-foreground">Rewrite it with one expression per line, or let a language model transcribe it. Slate still checks every step itself, and marks the reading for you to confirm.</p>
            <Button
              className="mt-3" variant="outline" size="sm" disabled={acting === "interpret"}
              onClick={() => void act("interpret", async () => setT((await api<{ trace: TraceData }>("/api/traces/" + id + "/interpret", { method: "POST" })).trace))}
            >
              {acting === "interpret" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />} Read it with a model
            </Button>
          </div>
        )}

        {d.status !== "needs-clarification" && <Feedback t={t} onSaved={setT} />}

        <div className="mt-10 grid gap-4 border-t border-border pt-6 md:grid-cols-[1fr_auto]">
          <ShareControls t={t} onChange={setT} />
          <div className="flex items-start gap-2 md:justify-end">
            <Button asChild variant="ghost" size="sm"><Link href="/app"><Plus className="h-3.5 w-3.5" /> Check something else</Link></Button>
            <Button
              variant="ghost" size="sm" className="text-muted-foreground hover:text-destructive"
              onClick={() => {
                if (!confirm("Delete this trace? This cannot be undone.")) return;
                void act("delete", async () => {
                  await api("/api/traces/" + id, { method: "DELETE" });
                  router.push("/app");
                });
              }}
            >
              <Trash2 className="h-3.5 w-3.5" /> Delete
            </Button>
          </div>
        </div>
      </main>
    </Shell>
  );
}

function Shell({ children, title }: { children: React.ReactNode; title?: string }) {
  return (
    <div className="min-h-screen">
      <AppHeader>
        <span className="text-border" aria-hidden="true">/</span>
        <span className="truncate text-sm font-medium">Trace{title ? " · " + title : ""}</span>
      </AppHeader>
      {children}
    </div>
  );
}

function Feedback({ t, onSaved }: { t: TraceData; onSaved: (t: TraceData) => void }) {
  const [helped, setHelped] = React.useState<"yes" | "partly" | "no" | null>(t.feedback?.helped ?? null);
  const [right, setRight] = React.useState<"yes" | "no" | "unsure" | null>(t.feedback?.diagnosisRight ?? null);
  const [unclear, setUnclear] = React.useState(t.feedback?.unclear ?? "");
  const [saved, setSaved] = React.useState(Boolean(t.feedback));
  const save = async (h = helped, r = right) => {
    if (!h) return;
    const next = await api<TraceData>("/api/traces/" + t.id, { method: "PATCH", json: { feedback: { helped: h, diagnosisRight: r, unclear } } });
    onSaved(next);
    setSaved(true);
  };
  const chip = (active: boolean) => cn("rounded-full border px-3 py-1 text-xs transition-colors", active ? "border-primary/50 bg-primary/10 text-foreground" : "border-border text-muted-foreground hover:text-foreground");
  return (
    <section aria-labelledby="fb" className="mt-8 rounded-xl border border-border p-4">
      <h2 id="fb" className="text-sm font-medium">Did this clear it up?</h2>
      <div className="mt-2 flex flex-wrap gap-2">
        {(["yes", "partly", "no"] as const).map((h) => (
          <button key={h} type="button" aria-pressed={helped === h} className={chip(helped === h)} onClick={() => { setHelped(h); setSaved(false); void save(h, right); }}>
            {h === "yes" ? "Yes" : h === "partly" ? "Partly" : "Not yet"}
          </button>
        ))}
      </div>
      {helped && (
        <div className="mt-3 space-y-3">
          {t.diagnosis.status === "error" && (
            <div>
              <p className="text-xs text-muted-foreground">Was the mistake Slate found the one you actually made?</p>
              <div className="mt-1.5 flex gap-2">
                {(["yes", "no", "unsure"] as const).map((r) => (
                  <button key={r} type="button" aria-pressed={right === r} className={chip(right === r)} onClick={() => { setRight(r); setSaved(false); void save(helped, r); }}>
                    {r === "yes" ? "Yes" : r === "no" ? "No" : "Not sure"}
                  </button>
                ))}
              </div>
            </div>
          )}
          {helped !== "yes" && (
            <div className="flex flex-col gap-2 sm:flex-row">
              <label htmlFor="unclear" className="sr-only">What's still unclear?</label>
              <input id="unclear" value={unclear} onChange={(e) => { setUnclear(e.target.value); setSaved(false); }} maxLength={500} placeholder="What's still unclear? (optional)" className="h-9 min-w-0 flex-1 rounded-lg border border-input bg-background/60 px-3 text-sm outline-none focus-visible:border-primary/60" />
              <Button size="sm" variant="outline" onClick={() => void save()} disabled={saved}>{saved ? <><Check className="h-3.5 w-3.5" /> Saved</> : "Send"}</Button>
            </div>
          )}
          {helped === "yes" && saved && <p className="text-xs text-success">Thanks. The practice problem above is the real test.</p>}
        </div>
      )}
    </section>
  );
}

function ShareControls({ t, onChange }: { t: TraceData; onChange: (t: TraceData) => void }) {
  const [busy, setBusy] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  const url = t.share.token ? (typeof window !== "undefined" ? window.location.origin : "") + "/s/" + t.share.token : null;
  const set = async (mode: TraceData["share"]["mode"], extra: { includeAttempt?: boolean; rotate?: boolean } = {}) => {
    setBusy(true);
    try {
      onChange(await api<TraceData>("/api/traces/" + t.id, { method: "PATCH", json: { share: { mode, ...extra } } }));
    } finally {
      setBusy(false);
    }
  };
  const modes = [
    { mode: "private" as const, icon: Lock, label: "Private", hint: "Only this browser" },
    { mode: "unlisted" as const, icon: Link2, label: "Unlisted", hint: "Anyone with the link" },
    { mode: "public" as const, icon: Globe, label: "Public", hint: "Link, and findable in search" },
  ];
  return (
    <section aria-labelledby="share-h">
      <h2 id="share-h" className="text-sm font-medium">Share this explanation</h2>
      <p className="mt-1 text-xs text-muted-foreground">People you share with see the problem, the checked explanation, the interactive picture and a challenge to try. Your own working stays private unless you include it.</p>
      <div role="radiogroup" aria-label="Who can see it" className="mt-3 flex flex-wrap gap-2">
        {modes.map((m) => (
          <button
            key={m.mode} type="button" role="radio" aria-checked={t.share.mode === m.mode} disabled={busy} onClick={() => void set(m.mode)}
            className={cn("flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-colors", t.share.mode === m.mode ? "border-primary/50 bg-primary/10" : "border-border hover:border-border")}
          >
            <m.icon className="h-3.5 w-3.5" /> <span><span className="block font-medium text-foreground">{m.label}</span><span className="text-muted-foreground">{m.hint}</span></span>
          </button>
        ))}
      </div>
      {url && (
        <div className="mt-3 space-y-2">
          <div className="flex items-center gap-2">
            <input readOnly value={url} aria-label="Share link" className="h-9 min-w-0 flex-1 rounded-lg border border-input bg-background/60 px-3 font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
            <Button size="sm" variant="outline" onClick={() => { void navigator.clipboard?.writeText(url).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1800); }); }}>
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {copied ? "Copied" : "Copy"}
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <label className="flex items-center gap-2 text-muted-foreground">
              <input type="checkbox" checked={t.share.includeAttempt} disabled={busy} onChange={(e) => void set(t.share.mode, { includeAttempt: e.target.checked })} className="accent-sky-300" />
              Include my working and where it broke
            </label>
            <button type="button" disabled={busy} onClick={() => void set(t.share.mode, { rotate: true })} className="flex items-center gap-1 text-muted-foreground hover:text-foreground">
              <RefreshCw className="h-3 w-3" /> New link (the old one stops working)
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
