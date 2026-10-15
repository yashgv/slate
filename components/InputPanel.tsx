"use client";

import * as React from "react";
import { ArrowRight, FileText, ImageIcon, Loader2, Paperclip, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PanelHeader } from "@/components/PanelHeader";
import { cn } from "@/lib/utils";
import { PRESETS } from "@/lib/presets";
import type { RenderOptions } from "@/lib/schema";

/** Route handlers cap out around 4.5 MB of body, and we inline attachments. */
const MAX_FILE_BYTES = 3.5 * 1024 * 1024;

export type Attachment = { name: string; mime: string; data: string; size: number };

const EXAMPLES = [
  "Why the derivative of x² is 2x — secant lines sliding into a tangent",
  "Fourier series: build a square wave from rotating circles",
  "Bayes' theorem with a population of dots and a positive test",
  "How gradient descent rolls downhill on a loss surface",
];

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

function readAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsText(file);
  });
}

const TEXTUAL = /^(text\/|application\/(json|xml|x-tex|csv))/;

function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; hint?: string }[];
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-lg border bg-background/50 p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          title={o.hint}
          onClick={() => onChange(o.value)}
          className={cn(
            "flex-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors",
            value === o.value
              ? "bg-secondary text-foreground shadow-sm ring-1 ring-primary/30"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function InputPanel({
  prompt,
  setPrompt,
  attachments,
  setAttachments,
  options,
  setOptions,
  onGenerate,
  busy,
  error,
}: {
  prompt: string;
  setPrompt: (v: string) => void;
  attachments: Attachment[];
  setAttachments: (v: Attachment[]) => void;
  options: RenderOptions;
  setOptions: (v: RenderOptions) => void;
  onGenerate: () => void;
  busy: boolean;
  error?: string | null;
}) {
  const [dragging, setDragging] = React.useState(false);
  const [fileError, setFileError] = React.useState<string | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);

  const addFiles = React.useCallback(
    async (files: FileList | File[]) => {
      setFileError(null);
      const next: Attachment[] = [];
      for (const file of Array.from(files)) {
        if (file.size > MAX_FILE_BYTES) {
          setFileError(file.name + " is larger than 3.5 MB — shrink it or paste the text instead.");
          continue;
        }
        const mime = file.type || "application/octet-stream";
        try {
          const data = TEXTUAL.test(mime) ? await readAsText(file) : await readAsDataUrl(file);
          next.push({ name: file.name, mime, data, size: file.size });
        } catch {
          setFileError("Could not read " + file.name);
        }
      }
      if (next.length) setAttachments([...attachments, ...next].slice(0, 8));
    },
    [attachments, setAttachments],
  );

  const set = <K extends keyof RenderOptions>(key: K, value: RenderOptions[K]) =>
    setOptions({ ...options, [key]: value });

  return (
    <Card className="flex min-h-[560px] flex-col overflow-hidden lg:h-full lg:min-h-0">
      <PanelHeader step={1} title="Describe" subtitle="What should the video explain?" />

      <CardContent className="scroll-thin flex flex-1 flex-col gap-5 overflow-y-auto pt-1">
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
            "rounded-xl border bg-background/50 transition-colors focus-within:border-primary/60 focus-within:ring-2 focus-within:ring-primary/20",
            dragging && "border-primary bg-primary/5",
          )}
        >
          <Textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Explain the Pythagorean theorem by rearranging four triangles inside a square…"
            className="min-h-[132px] resize-none border-0 bg-transparent text-[15px] leading-relaxed focus-visible:ring-0"
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && !busy) onGenerate();
            }}
          />
          <div className="flex items-center gap-2 border-t border-border/60 px-2 py-1.5">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            >
              <Paperclip className="h-3.5 w-3.5" /> Attach
            </button>
            <span className="text-[11px] text-muted-foreground/70">images, PDFs, notes — or drop them here</span>
            <input
              ref={inputRef}
              type="file"
              multiple
              hidden
              accept="image/*,application/pdf,text/*,.md,.tex,.csv,.json"
              onChange={(e) => {
                if (e.target.files) void addFiles(e.target.files);
                e.target.value = "";
              }}
            />
          </div>
        </div>

        {!prompt.trim() && attachments.length === 0 && (
          <div className="-mt-2 flex flex-wrap gap-1.5">
            {EXAMPLES.map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => setPrompt(ex)}
                className="rounded-full border border-border/80 bg-secondary/40 px-2.5 py-1 text-left text-[11px] text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
              >
                {ex}
              </button>
            ))}
          </div>
        )}

        {attachments.length > 0 && (
          <ul className="-mt-2 flex flex-col gap-1.5">
            {attachments.map((a, i) => (
              <li
                key={a.name + i}
                className="flex items-center gap-2 rounded-lg border bg-secondary/40 px-2.5 py-1.5 text-xs"
              >
                {a.mime.startsWith("image/") ? (
                  <ImageIcon className="h-3.5 w-3.5 shrink-0 text-primary" />
                ) : (
                  <FileText className="h-3.5 w-3.5 shrink-0 text-primary" />
                )}
                <span className="truncate">{a.name}</span>
                <span className="ml-auto shrink-0 text-muted-foreground">
                  {(a.size / 1024).toFixed(0)} KB
                </span>
                <button
                  type="button"
                  aria-label={"Remove " + a.name}
                  onClick={() => setAttachments(attachments.filter((_, j) => j !== i))}
                  className="shrink-0 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}

        {fileError && <p className="-mt-2 text-xs text-destructive">{fileError}</p>}

        <div className="space-y-2">
          <Label>Look</Label>
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Visual style">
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
                    "group overflow-hidden rounded-lg border text-left transition-all",
                    active ? "border-primary/70 ring-2 ring-primary/25" : "hover:border-foreground/25",
                  )}
                >
                  <div className="relative h-11" style={{ background: p.background }}>
                    <svg viewBox="0 0 60 22" className="absolute inset-0 h-full w-full" preserveAspectRatio="none">
                      <path d="M4 18 C 20 18, 26 5, 56 4" fill="none" stroke={p.palette[0]} strokeWidth="1.6" />
                      <circle cx="56" cy="4" r="2" fill={p.palette[0]} />
                    </svg>
                    <div className="absolute bottom-1 left-1.5 flex gap-0.5">
                      {p.palette.slice(1).map((c) => (
                        <span key={c} className="h-1.5 w-1.5 rounded-full" style={{ background: c }} />
                      ))}
                    </div>
                  </div>
                  <div
                    className={cn(
                      "px-2 py-1 text-[11px] font-medium",
                      active ? "text-foreground" : "text-muted-foreground group-hover:text-foreground",
                    )}
                  >
                    {p.label}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label>Aspect</Label>
            <Segmented
              label="Aspect ratio"
              value={options.aspect}
              onChange={(v) => set("aspect", v)}
              options={[
                { value: "16:9", label: "16:9", hint: "Landscape" },
                { value: "9:16", label: "9:16", hint: "Vertical / shorts" },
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
                { value: "preview", label: "Preview", hint: "720p30 — fast" },
                { value: "hd", label: "HD", hint: "1080p60 — slower" },
              ]}
            />
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="seconds">Length</Label>
            <span className="font-mono text-xs tabular-nums text-foreground">{options.seconds}s</span>
          </div>
          <input
            id="seconds"
            type="range"
            min={10}
            max={120}
            step={5}
            value={options.seconds}
            onChange={(e) => set("seconds", Number(e.target.value))}
            className="h-2 w-full cursor-pointer accent-primary"
          />
        </div>

        {error && (
          <p className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {error}
          </p>
        )}
      </CardContent>

      <div className="border-t border-border/60 p-4">
        <Button
          variant="brand"
          size="lg"
          className="w-full"
          onClick={onGenerate}
          disabled={busy || (!prompt.trim() && attachments.length === 0)}
        >
          {busy ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> Writing the storyboard…
            </>
          ) : (
            <>
              Create storyboard <ArrowRight className="h-4 w-4" />
            </>
          )}
        </Button>
        <p className="mt-2 text-center text-[11px] text-muted-foreground/70">
          <kbd className="font-mono">Ctrl</kbd> + <kbd className="font-mono">Enter</kbd>
        </p>
      </div>
    </Card>
  );
}
