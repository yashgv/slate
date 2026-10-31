/**
 * Content-addressed artifacts: what a pipeline stage produced, stored under a
 * hash of everything that stage's output depends on, so the same inputs never
 * pay for the same work twice.
 *
 *   plan   prompt + options + attachments + planner prompt + model chain -> storyboard
 *   code   storyboard context + every scene spec + code versions        -> code that passed the check
 *
 * Rendered clips and check results are cached by the renderer itself, keyed by
 * the scene's code, the toolkit and the resolution (renderer/main.py).
 *
 * Entries live in DATA_DIR/cache/<kind>/<key>.json, written atomically, capped
 * per kind (oldest first). Concurrent requests for the same key share one
 * computation (`once`), so two identical lessons submitted together cost one
 * model call.
 */
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { log } from "./log";
import { recordCache } from "./metrics";
import { DATA_DIR } from "./store";

/**
 * Versions of the code that shapes each artifact. Bump one when its output
 * would change for the same inputs; only that artifact's entries go stale.
 */
export const VERSIONS = {
  /** Storyboard generation (prompt assembly, the brief step, post-processing). */
  plan: 2,
  /** Model-written scene code (prompts, normalisation). */
  code: 1,
  /** Scenes compiled from trusted templates (lib/templates.ts). */
  template: 1,
} as const;

const CACHE_DIR = path.join(DATA_DIR, "cache");
const MAX_ENTRIES = Math.max(10, Number(process.env.CACHE_MAX_ENTRIES || 400));

/** JSON with sorted keys and no undefined: equal values give equal strings. */
export function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, v) => {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      return Object.fromEntries(Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => [k, v[k]]));
    }
    return v;
  });
}

/** Stable hash of any JSON-able values (32 hex chars of SHA-256). */
export function hashOf(...parts: unknown[]): string {
  return createHash("sha256").update(canonical(parts)).digest("hex").slice(0, 32);
}

type Kind = "plan" | "code";

function entry(kind: Kind, key: string) {
  if (!/^[a-f0-9]{16,64}$/.test(key)) throw new Error("bad cache key");
  return path.join(CACHE_DIR, kind, key + ".json");
}

export async function cacheGet<T>(kind: Kind, key: string): Promise<T | null> {
  try {
    const file = entry(kind, key);
    const value = JSON.parse(await fs.readFile(file, "utf8")) as T;
    // Touch on use: pruning drops the least recently used first.
    const now = new Date();
    await fs.utimes(file, now, now).catch(() => undefined);
    recordCache(kind, true);
    return value;
  } catch {
    recordCache(kind, false);
    return null;
  }
}

let puts = 0;

export async function cachePut(kind: Kind, key: string, value: unknown): Promise<void> {
  try {
    const file = entry(kind, key);
    await fs.mkdir(path.dirname(file), { recursive: true });
    const tmp = file + "." + randomBytes(4).toString("hex") + ".tmp";
    await fs.writeFile(tmp, JSON.stringify(value), "utf8");
    await fs.rename(tmp, file);
    if (++puts % 25 === 0) void prune(kind);
  } catch (e: any) {
    // A cache that cannot be written only costs a recomputation.
    log.warn("cache.put_failed", { kind, error: e?.message });
  }
}

async function prune(kind: Kind) {
  const dir = path.join(CACHE_DIR, kind);
  const names = await fs.readdir(dir).catch(() => [] as string[]);
  if (names.length <= MAX_ENTRIES) return;
  const stats = await Promise.all(
    names.map(async (n) => ({ n, t: (await fs.stat(path.join(dir, n)).catch(() => null))?.mtimeMs ?? 0 })),
  );
  for (const { n } of stats.sort((a, b) => a.t - b.t).slice(0, names.length - MAX_ENTRIES)) {
    await fs.rm(path.join(dir, n), { force: true });
  }
}

const g = globalThis as unknown as { __slateInflight?: Map<string, Promise<unknown>> };
const inflight: Map<string, Promise<unknown>> = (g.__slateInflight ??= new Map());

/**
 * Run `fn` once per key at a time: a second caller with the same key while the
 * first is running gets the first one's result instead of starting its own.
 */
export function once<T>(kind: Kind, key: string, fn: () => Promise<T>): { promise: Promise<T>; shared: boolean } {
  const id = kind + ":" + key;
  const running = inflight.get(id) as Promise<T> | undefined;
  if (running) return { promise: running, shared: true };
  const promise = fn().finally(() => inflight.delete(id));
  inflight.set(id, promise);
  return { promise, shared: false };
}
