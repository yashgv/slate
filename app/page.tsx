"use client";

import * as React from "react";
import { Check } from "lucide-react";
import { InputPanel, type Attachment } from "@/components/InputPanel";
import { LogoMark, Wordmark } from "@/components/Logo";
import { OutputPanel, type RenderJob } from "@/components/OutputPanel";
import { PlanEditor } from "@/components/PlanEditor";
import { cn } from "@/lib/utils";
import type { Plan, RenderOptions } from "@/lib/schema";

const POLL_MS = 2000;
const POLL_TIMEOUT_MS = 16 * 60 * 1000;
/** Keep repairs bounded to 2 attempts so users never wait minutes on repeated failures. */
const MAX_REPAIRS = 2;

class HttpError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new HttpError((json as any).error || "Request failed (" + res.status + ")", res.status);
  return json as T;
}

const STEPS = ["Describe", "Storyboard", "Render"] as const;

function Stepper({ current, done }: { current: number; done: boolean }) {
  return (
    <ol className="hidden items-center gap-1 md:flex" aria-label="Progress">
      {STEPS.map((label, i) => {
        const complete = i < current || (done && i === current);
        const active = i === current && !done;
        return (
          <li key={label} className="flex items-center gap-1">
            {i > 0 && (
              <span className={cn("h-px w-6 transition-colors", i <= current ? "bg-primary/60" : "bg-border")} />
            )}
            <span
              className={cn(
                "flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors",
                active && "border-primary/50 bg-primary/10 text-foreground",
                complete && "border-transparent text-muted-foreground",
                !active && !complete && "border-transparent text-muted-foreground/60",
              )}
              aria-current={active ? "step" : undefined}
            >
              <span
                className={cn(
                  "grid h-4 w-4 place-items-center rounded-full text-[10px] font-semibold tabular-nums",
                  active && "bg-brand text-primary-foreground",
                  complete && "bg-success/20 text-success",
                  !active && !complete && "bg-secondary",
                )}
              >
                {complete ? <Check className="h-2.5 w-2.5" strokeWidth={3} /> : i + 1}
              </span>
              {label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export default function Home() {
  const [prompt, setPrompt] = React.useState("");
  const [attachments, setAttachments] = React.useState<Attachment[]>([]);
  const [options, setOptions] = React.useState<RenderOptions>({
    aspect: "16:9",
    quality: "preview",
    seconds: 30,
    preset: "kinema",
  });

  const [plan, setPlan] = React.useState<Plan | null>(null);
  const [planModel, setPlanModel] = React.useState<string | null>(null);
  const [code, setCode] = React.useState<string | null>(null);
  const [codeModel, setCodeModel] = React.useState<string | null>(null);
  const [job, setJob] = React.useState<RenderJob | null>(null);

  const [planning, setPlanning] = React.useState(false);
  const [rendering, setRendering] = React.useState(false);
  const [stage, setStage] = React.useState("Working…");
  const [planError, setPlanError] = React.useState<string | null>(null);
  const [renderError, setRenderError] = React.useState<string | null>(null);

  async function generatePlan() {
    setPlanning(true);
    setPlanError(null);
    try {
      const res = await postJson<{ plan: Plan; model: string }>("/api/plan", {
        prompt,
        attachments: attachments.map(({ name, mime, data }) => ({ name, mime, data })),
        options,
      });
      setPlan(res.plan);
      setPlanModel(res.model);
      // A new plan invalidates whatever was rendered from the old one.
      setCode(null);
      setJob(null);
      setRenderError(null);
    } catch (e: any) {
      setPlanError(e.message);
    } finally {
      setPlanning(false);
    }
  }

  /** Poll the renderer until the job settles or we hit the timeout. */
  async function waitForJob(jobId: string): Promise<RenderJob> {
    const deadline = Date.now() + POLL_TIMEOUT_MS;
    for (;;) {
      await new Promise((r) => setTimeout(r, POLL_MS));
      const res = await fetch("/api/render?jobId=" + encodeURIComponent(jobId), {
        cache: "no-store",
      });
      const j = (await res.json()) as RenderJob & { error?: string };
      if (!res.ok) throw new Error(j.error || "Polling failed");
      setJob(j);
      if (j.status === "done" || j.status === "error") return j;
      if (Date.now() > deadline) throw new Error("Render timed out after 16 minutes.");
    }
  }

  /** Start a render and wait for it. A sandbox rejection (422) counts as a failed job so it can be repaired. */
  async function renderCode(source: string, lenient = false): Promise<RenderJob> {
    try {
      const start = await postJson<{ id: string }>("/api/render", {
        code: source,
        options,
        title: plan?.title ?? "visualization",
        lenient,
      });
      return await waitForJob(start.id);
    } catch (e: any) {
      if (e instanceof HttpError && e.status === 422) {
        const rejected: RenderJob = { id: "", status: "error", progress: 100, error: e.message };
        setJob(rejected);
        return rejected;
      }
      throw e;
    }
  }

  async function renderPlan() {
    if (!plan) return;
    setRendering(true);
    setRenderError(null);
    setJob(null);

    try {
      setStage("Directing the animation…");
      const gen = await postJson<{ code: string; model: string }>("/api/code", { plan, options });
      let source = gen.code;
      setCode(source);
      setCodeModel(gen.model);

      setStage("Checking and rendering…");
      let result = await renderCode(source);

      // The last version that actually ran (the sandbox did not reject it). A
      // repair that returns unrunnable code is dropped, never built upon.
      const ran = (r: RenderJob) => r.id !== "";
      let runnable = ran(result) ? { code: source, result } : null;

      // Hand the errors back to a repair model a bounded number of times. The
      // last render is lenient: scenes that still crash are skipped, so the
      // loop always ends with a video when any scene works.
      for (let attempt = 1; result.status === "error" && attempt <= MAX_REPAIRS; attempt++) {
        const last = attempt === MAX_REPAIRS;
        const base = runnable ?? { code: source, result };
        setStage("Fixing the code (" + attempt + "/" + MAX_REPAIRS + ")…");
        try {
          const fixed = await postJson<{ code: string; model: string }>("/api/code", {
            plan,
            options,
            previousCode: base.code,
            error: base.result.error || base.result.logs || "unknown render error",
          });
          source = fixed.code;
          setCode(source);
          setCodeModel(fixed.model + " (repair " + attempt + ")");
        } catch {
          // Repair models rate-limited or down: salvage what renders instead of waiting.
          if (!runnable) break;
          setStage("Repair unavailable — rendering the scenes that work…");
          setCode(runnable.code);
          result = await renderCode(runnable.code, true);
          break;
        }

        setStage(last ? "Rendering (skipping any scene that still fails)…" : "Rendering the fixed code…");
        result = await renderCode(source, last);
        if (ran(result)) {
          runnable = { code: source, result };
        } else if (last && runnable) {
          // The final repair broke the file outright: salvage the last good one.
          setStage("Rendering the scenes that work…");
          setCode(runnable.code);
          result = await renderCode(runnable.code, true);
        }
      }

      if (result.status === "error") {
        setRenderError("Every scene still failed after " + MAX_REPAIRS + " repairs. See the error below.");
      }
    } catch (e: any) {
      setRenderError(e.message);
    } finally {
      setRendering(false);
    }
  }

  const step = job?.status === "done" ? 2 : rendering || job ? 2 : plan ? 1 : 0;

  return (
    <main className="flex h-screen flex-col">
      <header className="flex items-center gap-3 border-b border-border/60 bg-background/40 px-5 py-2.5 backdrop-blur">
        <LogoMark className="h-7 w-7" />
        <div className="flex items-baseline gap-2">
          <Wordmark />
          <span className="hidden text-xs text-muted-foreground sm:inline">ideas, in motion</span>
        </div>

        <div className="mx-auto">
          <Stepper current={step} done={job?.status === "done"} />
        </div>

        <span className="hidden items-center gap-1.5 rounded-full border border-border/80 px-2.5 py-1 font-mono text-[10px] text-muted-foreground lg:flex">
          <span className="h-1.5 w-1.5 rounded-full bg-success" />
          free models · OpenRouter
        </span>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-y-auto p-3 lg:grid-cols-[minmax(320px,360px)_minmax(0,1.3fr)_minmax(340px,1fr)] lg:overflow-hidden">
        <InputPanel
          prompt={prompt}
          setPrompt={setPrompt}
          attachments={attachments}
          setAttachments={setAttachments}
          options={options}
          setOptions={setOptions}
          onGenerate={generatePlan}
          busy={planning}
          error={planError}
        />

        <PlanEditor
          plan={plan}
          setPlan={setPlan}
          onRender={renderPlan}
          busy={rendering}
          planning={planning}
          stage={stage}
          planModel={planModel}
        />

        <OutputPanel
          job={job}
          code={code}
          codeModel={codeModel}
          title={plan?.title ?? "visualization"}
          stage={stage}
          busy={rendering}
          error={rendering ? null : renderError}
        />
      </div>
    </main>
  );
}
