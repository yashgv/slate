"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, ChevronDown, FileText, ImageIcon, Loader2, Paperclip, X } from "lucide-react";
import { Reading } from "@/components/create/Reading";
import { AlreadyExplained } from "@/components/gallery/AlreadyExplained";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Segmented } from "@/components/ui/segmented";
import { api } from "@/lib/client";
import { APPROACH_BRIEF, PRESETS } from "@/lib/presets";
import { APPROACHES, type RenderOptions } from "@/lib/schema";
import { cn } from "@/lib/utils";

/** Attachments travel inline as data: URLs, so keep them small. */
const MAX_FILE_BYTES = 3.5 * 1024 * 1024;
const TEXTUAL = /^(text\/|application\/(json|xml|x-tex|csv))/;

type Attachment = { name: string; mime: string; data: string; size: number };

/** One per domain Slate covers today: a quick way into the range. */
const EXAMPLES: { label: string; prompt: string }[] = [
  { label: "How gradient descent works", prompt: "Explain how gradient descent works: the loss curve, the gradient, the learning rate, convergence and divergence" },
  { label: "Why is the derivative of x² equal to 2x?", prompt: "Why the derivative of x² is 2x: secant lines sliding into a tangent" },
  { label: "Merge sort vs bubble sort", prompt: "Why merge sort beats bubble sort: run both on the same 8 numbers and count the comparisons" },
  { label: "BFS finds shortest paths", prompt: "Why breadth-first search finds the shortest path in an unweighted graph, and depth-first search does not" },
  { label: "What an eigenvector really is", prompt: "Eigenvectors: a matrix stretches the whole plane, yet two lines stay on themselves" },
  { label: "The best launch angle", prompt: "Projectile motion: why 45 degrees throws furthest, and why 30 and 60 degrees land in the same place" },
];

function read(file: File, asText: boolean): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    if (asText) r.readAsText(file);
    else r.readAsDataURL(file);
  });
}

const DEFAULTS: RenderOptions = {
  aspect: "16:9",
  quality: "preview",
  seconds: 45,
  preset: "slate",
  level: "undergrad",
  space: "auto",
  approach: "intuition",
};

export function Composer({ initialPrompt = "", heading = true }: { initialPrompt?: string; heading?: boolean }) {
  const router = useRouter();
  const [prompt, setPrompt] = React.useState(initialPrompt);
  const [attachments, setAttachments] = React.useState<Attachment[]>([]);
  const [options, setOptions] = React.useState<RenderOptions>(DEFAULTS);
  const [more, setMore] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [dragging, setDragging] = React.useState(false);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const textRef = React.useRef<HTMLTextAreaElement>(null);

  const set = <K extends keyof RenderOptions>(key: K, value: RenderOptions[K]) => setOptions((o) => ({ ...o, [key]: value }));
  const canCreate = (prompt.trim().length > 0 || attachments.length > 0) && !busy;

  async function addFiles(files: FileList | File[]) {
    setError(null);
    const next: Attachment[] = [];
    for (const file of Array.from(files)) {
      if (file.size > MAX_FILE_BYTES) {
        setError(file.name + " is larger than 3.5 MB. Shrink it, or paste the text instead.");
        continue;
      }
      const mime = file.type || "application/octet-stream";
      try {
        next.push({ name: file.name, mime, data: await read(file, TEXTUAL.test(mime)), size: file.size });
      } catch {
        setError("Could not read " + file.name + ".");
      }
    }
    if (next.length) setAttachments((a) => [...a, ...next].slice(0, 8));
  }

  async function create() {
    if (!canCreate) return;
    setBusy(true);
    setError(null);
    try {
      const { id } = await api<{ id: string }>("/api/lessons", {
        method: "POST",
        json: { prompt, options, attachments: attachments.map(({ name, mime, data }) => ({ name, mime, data })) },
      });
      router.push("/lesson/" + id);
    } catch (e: any) {
      setError(e.message);
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="compose-title" className="w-full">
      <h2 id="compose-title" className={heading ? "t-h2" : "sr-only"}>
        What do you want to understand?
      </h2>
      {heading && (
        <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-muted-foreground">
          A concept, a problem, an algorithm or some notes. Slate picks the clearest way to show it: an animation, an experiment you can
          change, or a step-by-step derivation, and checks what it can.
        </p>
      )}

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void addFiles(e.dataTransfer.files);
        }}
        className={cn(
          "mt-5 rounded-2xl border bg-card elev-2 transition-colors focus-within:border-primary/60",
          dragging && "border-primary bg-primary/5",
        )}
      >
        <label htmlFor="prompt" className="sr-only">
          Describe what you want to understand
        </label>
        <textarea
          id="prompt"
          ref={textRef}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          maxLength={4000}
          rows={3}
          placeholder="e.g. Why does a learning rate that is too large make training diverge?"
          className="block min-h-[112px] w-full resize-none rounded-t-2xl bg-transparent px-5 pb-2 pt-4 text-[16px] leading-relaxed outline-none placeholder:text-muted-foreground/60"
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter") void create();
          }}
        />

        {attachments.length > 0 && (
          <ul className="flex flex-wrap gap-1.5 px-4 pb-2" aria-label="Attachments">
            {attachments.map((a, i) => (
              <li key={a.name + i} className="flex items-center gap-1.5 rounded-md border bg-secondary/50 py-1 pl-2 pr-1 text-xs">
                {a.mime.startsWith("image/") ? <ImageIcon className="h-3.5 w-3.5 text-primary" /> : <FileText className="h-3.5 w-3.5 text-primary" />}
                <span className="max-w-[12rem] truncate">{a.name}</span>
                <button
                  type="button"
                  aria-label={"Remove " + a.name}
                  onClick={() => setAttachments(attachments.filter((_, j) => j !== i))}
                  className="rounded p-0.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
                >
                  <X className="h-3 w-3" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="flex flex-wrap items-center gap-2 border-t border-border/60 px-3 py-2.5">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Paperclip className="h-3.5 w-3.5" /> Attach a problem
          </button>
          <input
            ref={fileRef}
            type="file"
            multiple
            hidden
            accept="image/*,application/pdf,text/*,.md,.tex,.csv,.json"
            onChange={(e) => {
              if (e.target.files) void addFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <span className="hidden text-[11px] text-muted-foreground/60 sm:inline">photo, PDF or notes</span>
          <div className="ml-auto flex items-center gap-3">
            <span className="hidden text-[11px] text-muted-foreground/60 md:inline">
              <kbd className="font-mono">Ctrl</kbd>+<kbd className="font-mono">Enter</kbd>
            </span>
            <Button variant="brand" onClick={() => void create()} disabled={!canCreate} className="min-w-[9.5rem]">
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Starting…
                </>
              ) : (
                <>
                  Build the lesson <ArrowRight className="h-4 w-4" />
                </>
              )}
            </Button>
          </div>
        </div>
      </div>

      <Reading text={prompt} />
      <AlreadyExplained prompt={prompt} />

      {error && (
        <p role="alert" className="mt-3 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      <fieldset className="mt-6">
        <legend className="mb-2 text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">Explain it</legend>
        <div role="radiogroup" aria-label="Explanation style" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {APPROACHES.map((a) => {
            const active = options.approach === a;
            return (
              <button
                key={a}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => set("approach", a)}
                className={cn(
                  "rounded-xl border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active ? "border-primary/60 bg-primary/[0.07]" : "border-border bg-card/50 hover:border-foreground/20",
                )}
              >
                <span className={cn("block text-[13px] font-medium", active ? "text-foreground" : "text-foreground/85")}>
                  {APPROACH_BRIEF[a].label}
                </span>
                <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">{APPROACH_BRIEF[a].hint}</span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="mt-4 flex flex-wrap items-end gap-x-6 gap-y-3">
        <div className="w-full max-w-[17rem] space-y-1.5">
          <Label>For</Label>
          <Segmented
            label="Audience level"
            value={options.level}
            onChange={(v) => set("level", v)}
            options={[
              { value: "school", label: "School", hint: "Intuition first, concrete numbers, minimal notation" },
              { value: "undergrad", label: "University", hint: "Calculus and linear algebra assumed" },
              { value: "graduate", label: "Graduate", hint: "Full rigor and notation" },
            ]}
          />
        </div>
        <button
          type="button"
          onClick={() => setMore(!more)}
          aria-expanded={more}
          aria-controls="more-options"
          className="flex items-center gap-1 rounded-md px-1 py-1.5 text-xs text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Video options
          <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", more && "rotate-180")} />
        </button>
      </div>

      {more && (
        <div id="more-options" className="mt-4 grid gap-5 rounded-2xl border bg-card/50 p-4 sm:grid-cols-2">
          <div className="space-y-2 sm:col-span-2">
            <Label>Look</Label>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6" role="radiogroup" aria-label="Visual style">
              {(Object.keys(PRESETS) as RenderOptions["preset"][]).map((key) => {
                const p = PRESETS[key];
                const active = options.preset === key;
                return (
                  <button
                    key={key}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    title={p.mood}
                    onClick={() => set("preset", key)}
                    className={cn(
                      "overflow-hidden rounded-lg border text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      active ? "border-primary/70 ring-1 ring-primary/40" : "hover:border-foreground/25",
                    )}
                  >
                    <svg viewBox="0 0 60 26" className="block h-10 w-full" style={{ background: p.background }} aria-hidden="true">
                      <path d="M4 21 C 20 21, 26 6, 56 5" fill="none" stroke={p.palette[0]} strokeWidth="1.6" />
                      <line x1="14" y1="24" x2="46" y2="8" stroke={p.palette[1]} strokeWidth="1" />
                      <circle cx="31" cy="15.5" r="2" fill={p.palette[2]} />
                    </svg>
                    <span className={cn("block px-2 py-1 text-[11px]", active ? "text-foreground" : "text-muted-foreground")}>{p.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="space-y-2">
            <Label>Dimension</Label>
            <Segmented
              label="2D or 3D"
              value={options.space}
              onChange={(v) => set("space", v)}
              options={[
                { value: "auto", label: "Auto", hint: "3D only where depth carries the idea" },
                { value: "2d", label: "2D" },
                { value: "3d", label: "3D", hint: "Surfaces, solids and space curves" },
              ]}
            />
          </div>
          <div className="space-y-2">
            <Label>Aspect</Label>
            <Segmented
              label="Aspect ratio"
              value={options.aspect}
              onChange={(v) => set("aspect", v)}
              options={[
                { value: "16:9", label: "16:9", hint: "Landscape" },
                { value: "9:16", label: "9:16", hint: "Vertical" },
                { value: "1:1", label: "1:1", hint: "Square" },
              ]}
            />
          </div>
          <div className="space-y-2">
            <Label>Quality</Label>
            <Segmented
              label="Quality"
              value={options.quality}
              onChange={(v) => set("quality", v)}
              options={[
                { value: "preview", label: "Preview", hint: "540p, renders fast" },
                { value: "hd", label: "HD", hint: "1080p, renders slower" },
              ]}
            />
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="seconds">Length</Label>
              <span className="figure text-xs">{options.seconds}s</span>
            </div>
            <input
              id="seconds"
              type="range"
              min={15}
              max={180}
              step={5}
              value={options.seconds}
              onChange={(e) => set("seconds", Number(e.target.value))}
              className="slider w-full"
            />
          </div>
        </div>
      )}

      {!prompt.trim() && attachments.length === 0 && (
        <div className="mt-8">
          <p className="mb-2 text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">Or start from</p>
          <ul className="flex flex-wrap gap-2">
            {EXAMPLES.map((ex) => (
              <li key={ex.label}>
                <button
                  type="button"
                  onClick={() => {
                    setPrompt(ex.prompt);
                    textRef.current?.focus();
                  }}
                  className="rounded-full border border-border/80 bg-card/40 px-3 py-1.5 text-left text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {ex.label}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
