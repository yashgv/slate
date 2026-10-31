"use client";

import * as React from "react";
import Link from "next/link";
import { Download, Loader2, LogOut, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/dashboard/Shell";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { api, useSession } from "@/lib/client";
import { applyDisplay, DEFAULT_DISPLAY, readDisplay, type Display } from "@/lib/theme";

/** Account, display and data: everything a learner controls about Slate, in one place. */
export default function SettingsPage() {
  return (
    <main id="main" className="mx-auto w-full max-w-3xl space-y-10 px-4 pb-20 pt-8 sm:px-8 lg:pt-12">
      <PageHeader title="Settings" />
      <Account />
      <DisplaySettings />
      <DataControls />
    </main>
  );
}

function Section({ id, title, children, note }: { id: string; title: string; note?: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={id + "-h"} className="scroll-mt-20 rounded-2xl bg-card p-5 elev-1 sm:p-6">
      <h2 id={id + "-h"} className="t-h2">{title}</h2>
      {note && <p className="mt-1 text-sm text-muted-foreground">{note}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

const field = "mt-1.5 h-10 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/25";

function Account() {
  const session = useSession();
  const [mode, setMode] = React.useState<"signin" | "signup">("signup");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [name, setName] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState<string | null>(null);
  const [pw, setPw] = React.useState({ current: "", next: "" });

  const changed = () => window.dispatchEvent(new Event("slate-session"));

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await api("/api/auth/" + mode, { method: "POST", json: mode === "signup" ? { email, password, name } : { email, password } });
      setPassword("");
      changed();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function signOut() {
    await api("/api/auth/signout", { method: "POST" });
    // A fresh browser identity: reload so every page forgets the previous person's work.
    window.location.href = "/app";
  }
  async function changePassword() {
    setError(null);
    setDone(null);
    try {
      await api("/api/auth/password", { method: "POST", json: pw });
      setPw({ current: "", next: "" });
      setDone("Password changed. Other devices have been signed out.");
    } catch (e: any) {
      setError(e.message);
    }
  }

  if (!session.loaded) return <Section id="account" title="Account"><div className="h-24 shimmer rounded-lg bg-secondary" /></Section>;

  if (session.user) {
    return (
      <Section id="account" title="Account" note="Your lessons, traces, collections and practice follow you to every device you sign in on.">
        <p className="text-sm">
          Signed in as <span className="font-medium">{session.user.email}</span>
          {session.user.name && <> ({session.user.name})</>}.
        </p>
        <Button variant="outline" size="sm" className="mt-3" onClick={() => void signOut()}>
          <LogOut className="h-3.5 w-3.5" /> Sign out
        </Button>
        <form
          className="mt-6 grid gap-3 border-t pt-5 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            void changePassword();
          }}
        >
          <label className="text-sm">Current password<input type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} className={field} /></label>
          <label className="text-sm">New password<input type="password" autoComplete="new-password" minLength={10} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} className={field} /></label>
          <Button type="submit" variant="secondary" disabled={!pw.current || pw.next.length < 10}>Change</Button>
        </form>
        {done && <p role="status" className="mt-3 text-sm text-success">{done}</p>}
        {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      </Section>
    );
  }

  return (
    <Section id="account" title="Account" note="Optional. Without one, your work stays private to this browser. With one, it follows you to every device; what you made here comes with you.">
      <Segmented
        label="Account action"
        value={mode}
        onChange={setMode}
        className="max-w-xs"
        options={[
          { value: "signup", label: "Create account" },
          { value: "signin", label: "Sign in" },
        ]}
      />
      <form
        className="mt-4 grid gap-3 sm:max-w-md"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {mode === "signup" && (
          <label className="text-sm">Name <span className="text-muted-foreground">(optional)</span><input autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className={field} /></label>
        )}
        <label className="text-sm">Email<input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={field} /></label>
        <label className="text-sm">
          Password {mode === "signup" && <span className="text-muted-foreground">(at least 10 characters)</span>}
          <input type="password" required minLength={mode === "signup" ? 10 : 1} autoComplete={mode === "signup" ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} className={field} />
        </label>
        <Button type="submit" variant="brand" disabled={busy || !email || !password}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} {mode === "signup" ? "Create account" : "Sign in"}
        </Button>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </form>
    </Section>
  );
}

function DisplaySettings() {
  const [d, setD] = React.useState<Display>(DEFAULT_DISPLAY);
  React.useEffect(() => setD(readDisplay()), []);
  const set = (patch: Partial<Display>) => {
    const next = { ...d, ...patch };
    setD(next);
    applyDisplay(next);
  };
  return (
    <Section id="display" title="Display" note="Saved in this browser only.">
      <div className="grid gap-5 sm:grid-cols-3">
        <div className="space-y-1.5">
          <p className="t-label text-muted-foreground">Theme</p>
          <Segmented label="Theme" value={d.theme} onChange={(v) => set({ theme: v })} options={[{ value: "system", label: "Auto" }, { value: "light", label: "Light" }, { value: "dark", label: "Dark" }]} />
        </div>
        <div className="space-y-1.5">
          <p className="t-label text-muted-foreground">Contrast</p>
          <Segmented label="Contrast" value={d.contrast} onChange={(v) => set({ contrast: v })} options={[{ value: "system", label: "Standard" }, { value: "more", label: "High" }]} />
        </div>
        <div className="space-y-1.5">
          <p className="t-label text-muted-foreground">Motion</p>
          <Segmented label="Motion" value={d.motion} onChange={(v) => set({ motion: v })} options={[{ value: "system", label: "Auto" }, { value: "reduce", label: "Reduced" }]} />
        </div>
      </div>
      <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
        Reduced motion stops interface animation and makes labs jump to the result instead of playing. Videos never autoplay; their speed and captions are in
        the player.
      </p>
    </Section>
  );
}

function DataControls() {
  const session = useSession();
  const [busy, setBusy] = React.useState<string | null>(null);
  async function wipe(account: boolean) {
    const what = account ? "your account and everything in it" : "every lesson, trace, collection and practice record";
    if (!confirm(`Delete ${what}? Share links stop working. This cannot be undone.`)) return;
    setBusy(account ? "account" : "data");
    await api("/api/me" + (account ? "?account=1" : ""), { method: "DELETE" }).catch(() => undefined);
    window.location.href = "/app";
  }
  return (
    <Section id="data" title="Your data" note="Private by default. Nothing you make is used for analytics, shown to anyone or used to train anything.">
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline">
          <a href="/api/me" download>
            <Download className="h-4 w-4" /> Download everything (JSON)
          </a>
        </Button>
        <Button variant="outline" className="text-destructive" onClick={() => void wipe(false)} disabled={busy !== null}>
          <Trash2 className="h-4 w-4" /> Delete all my work
        </Button>
        {session.user && (
          <Button variant="outline" className="text-destructive" onClick={() => void wipe(true)} disabled={busy !== null}>
            <Trash2 className="h-4 w-4" /> Delete my account
          </Button>
        )}
      </div>
      <p className="mt-4 text-xs text-muted-foreground">
        What is stored and why: <Link href="/privacy" className="underline underline-offset-2">Privacy</Link>.
      </p>
    </Section>
  );
}
