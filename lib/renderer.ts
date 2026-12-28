/** Server-side access to the Python render service. */

function rendererUrl() {
  const url = process.env.RENDERER_URL;
  if (!url) throw new Error("RENDERER_URL is not set. Start the /renderer service and point to it.");
  return url.replace(/\/+$/, "");
}

function rendererHeaders(): Record<string, string> {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  if (process.env.RENDERER_TOKEN) h["x-api-key"] = process.env.RENDERER_TOKEN;
  return h;
}

/**
 * The renderer API this app needs (renderer/main.py -> API_VERSION).
 * 4 = per-scene segments in the finished job, cancellation, a bounded queue.
 * 5 = check mode predicts render time (too-heavy scenes fail fast), readable tracebacks.
 * 6 = shared TeX cache, cached check results, per-scene stats, scene time_scale.
 * 7 = picturekit: SVG art and picture scenes.
 * 8 = atlas and diagrams: pictures for every subject.
 */
const RENDERER_API = 8;

class RendererOutdatedError extends Error {}

let healthy: { at: number; url: string } | null = null;

/**
 * Refuse a renderer built from older code. An outdated image has no maths
 * toolkit (or an older sandbox), so it rejects every script with "import from
 * 'motionkit' is not allowed": an error no repair pass can fix, which would
 * otherwise burn a repair round and model quota on every video. Cached for a
 * minute once it passes.
 */
export async function assertRendererCurrent(): Promise<void> {
  const url = rendererUrl();
  if (healthy && healthy.url === url && Date.now() - healthy.at < 60_000) return;
  let health: { api?: number; ok?: boolean } = {};
  try {
    const res = await fetch(url + "/health", { cache: "no-store", signal: AbortSignal.timeout(8_000) });
    health = await res.json();
  } catch (e: any) {
    throw new Error("Cannot reach the renderer at " + url + ": " + (e?.message ?? e));
  }
  if (!health.api || health.api < RENDERER_API) {
    throw new RendererOutdatedError(
      "The renderer at " + url + " is running an old build (renderer API " + (health.api ?? 1) +
        ", this app needs " + RENDERER_API + "), so it cannot run Slate's maths toolkit. Rebuild and restart it: " +
        "`cd renderer && docker build -t slate-renderer .` then restart the container " +
        "(with Compose: `docker compose up -d --build`).",
    );
  }
  healthy = { at: Date.now(), url };
}

export type AuditIssue = { kind: string; line: number | null; t: number; message: string };

export type RendererJob = {
  id: string;
  status: "queued" | "rendering" | "done" | "error" | "cancelled";
  progress?: number;
  message?: string;
  error?: string | null;
  logs?: string | null;
  scenes?: string[];
  /** motionkit's layout audit per rendered scene. */
  audit?: Record<string, AuditIssue[]>;
  /** One contact sheet (four frames) per rendered scene, served from /files. */
  sheets?: { scene: string; file: string }[];
  /** Where each scene sits in video.mp4, in seconds. */
  segments?: { scene: string; start: number; duration: number }[];
  skipped?: { scene: string; error: string }[];
  /** One key frame per rendered scene, served from /files. */
  frames?: { scene: string; file: string }[];
  /** Check mode: scenes that ran, that failed, and each one's predicted render time. */
  passed?: string[];
  failed?: string[];
  costs?: Record<string, { seconds: number; predicted: number }>;
  /** Per scene: seconds the renderer spent, and whether the cache answered. */
  stats?: Record<string, { seconds: number; cached: boolean }>;
};

/** The renderer restarted and forgot the job (its caches survive, so resubmitting is cheap). */
export class UnknownJob extends Error {}

export async function fetchJob(jobId: string): Promise<RendererJob> {
  const res = await fetch(rendererUrl() + "/jobs/" + encodeURIComponent(jobId), {
    headers: rendererHeaders(),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  // The renderer keeps jobs in memory: a restart forgets them.
  if (res.status === 404) throw new UnknownJob("The renderer no longer knows this job (it may have restarted).");
  if (!res.ok) throw new Error("Renderer job lookup failed: HTTP " + res.status);
  return res.json();
}

/** The script failed the renderer's static sandbox check (fixable by a repair). */
export class ScriptRejected extends Error {}
/** The renderer is at capacity; try again later. */
class RendererBusy extends Error {}

export type RenderRequest = {
  code: string;
  options: unknown;
  lenient?: boolean;
  check?: boolean;
  /** Check mode: only these scenes. */
  only?: string[];
};

/** Waits before each retry of a busy or unreachable renderer (ms): about a minute in all. */
const RETRY_DELAYS = [2_000, 4_000, 8_000, 16_000, 30_000];

/**
 * Submit a job. A full queue (429) or an unreachable renderer is retried with
 * exponential backoff: it says nothing about the script, so it must not cost a
 * repair. A sandbox rejection (422) is final.
 */
export async function startRender(req: RenderRequest, signal?: AbortSignal): Promise<string> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await startOnce(req);
    } catch (e) {
      const transient = e instanceof RendererBusy || (!(e instanceof ScriptRejected) && !(e instanceof RendererOutdatedError) && isNetworkError(e));
      if (!transient || attempt >= RETRY_DELAYS.length || signal?.aborted) throw e;
      await sleep(RETRY_DELAYS[attempt], signal);
    }
  }
}

function isNetworkError(e: unknown) {
  const msg = String((e as any)?.message ?? e) + " " + String((e as any)?.cause?.code ?? "");
  return /Cannot reach the renderer|fetch failed|ECONNREFUSED|ECONNRESET|ETIMEDOUT|HTTP 50[234]|TimeoutError|aborted due to timeout/i.test(msg);
}

function sleep(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(t);
      reject(new DOMException("Cancelled", "AbortError"));
    }, { once: true });
  });
}

async function startOnce(req: RenderRequest): Promise<string> {
  await assertRendererCurrent();
  const res = await fetch(rendererUrl() + "/render", {
    method: "POST",
    headers: rendererHeaders(),
    body: JSON.stringify(req),
    signal: AbortSignal.timeout(30_000),
  });
  const text = await res.text();
  if (res.status === 422) {
    let detail = text;
    try {
      detail = JSON.parse(text).detail ?? text;
    } catch {
      /* plain text */
    }
    throw new ScriptRejected(String(detail).slice(0, 2000));
  }
  if (res.status === 429) throw new RendererBusy("The renderer's queue is full. Try again in a few minutes.");
  if (res.status >= 502 && res.status <= 504) throw new Error("Cannot reach the renderer: HTTP " + res.status);
  if (!res.ok) throw new Error("Renderer rejected the job: HTTP " + res.status + " " + text.slice(0, 300));
  return JSON.parse(text).id;
}

async function cancelJob(jobId: string): Promise<void> {
  await fetch(rendererUrl() + "/jobs/" + encodeURIComponent(jobId), {
    method: "DELETE",
    headers: rendererHeaders(),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => undefined);
}

/** Poll until the job settles. Aborting the signal cancels the job on the renderer. */
export async function waitForJob(
  jobId: string,
  opts: { signal?: AbortSignal; timeoutMs: number; onProgress?: (job: RendererJob) => void },
): Promise<RendererJob> {
  const deadline = Date.now() + opts.timeoutMs;
  let misses = 0;
  let polls = 0;
  for (;;) {
    if (opts.signal?.aborted) {
      await cancelJob(jobId);
      throw new DOMException("Cancelled", "AbortError");
    }
    // Checks and cached renders settle in well under a second: look early, then every 2 s.
    await new Promise((r) => setTimeout(r, polls++ < 4 ? 500 : 2000));
    let job: RendererJob;
    try {
      job = await fetchJob(jobId);
      misses = 0;
    } catch (e) {
      // A blip is not a failure; a renderer that is gone for a minute is.
      if (e instanceof UnknownJob || ++misses > 30) throw e;
      continue;
    }
    opts.onProgress?.(job);
    if (job.status === "done" || job.status === "error" || job.status === "cancelled") return job;
    if (Date.now() > deadline) {
      await cancelJob(jobId);
      throw new Error("The render took longer than " + Math.round(opts.timeoutMs / 60_000) + " minutes and was stopped.");
    }
  }
}

/** Stream one of a job's files (video, key frame) from the renderer. */
export async function fetchJobFile(jobId: string, name: string): Promise<Response> {
  const headers = rendererHeaders();
  delete headers["Content-Type"];
  const res = await fetch(rendererUrl() + "/files/" + encodeURIComponent(jobId) + "/" + encodeURIComponent(name), {
    headers,
    cache: "no-store",
    signal: AbortSignal.timeout(120_000),
  });
  if (!res.ok || !res.body) throw new Error("Could not fetch " + name + " from the renderer: HTTP " + res.status);
  return res;
}

/**
 * A job file as a data: URL. Read from the renderer's own /files endpoint, not
 * Blob, so it works with or without Blob configured.
 */
export async function fetchJobImage(jobId: string, file: string): Promise<string> {
  const headers = rendererHeaders();
  delete headers["Content-Type"];
  const res = await fetch(
    rendererUrl() + "/files/" + encodeURIComponent(jobId) + "/" + encodeURIComponent(file),
    { headers, cache: "no-store", signal: AbortSignal.timeout(15_000) },
  );
  if (!res.ok) throw new Error("Could not fetch " + file + ": HTTP " + res.status);
  const mime = res.headers.get("content-type") || "image/jpeg";
  return "data:" + mime + ";base64," + Buffer.from(await res.arrayBuffer()).toString("base64");
}
