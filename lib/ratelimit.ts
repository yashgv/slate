/**
 * Rate limits: a fixed window per key, in memory. One web process on one
 * machine (docker-compose.yml), so memory is the right store; a restart
 * forgets the counts, which only ever errs towards letting someone in.
 *
 * Keys are a scope plus the browser identity or a hash of the IP, never the
 * raw IP: nothing here is logged or persisted.
 */
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { HttpError } from "./access";

type Window = { start: number; count: number };
const windows = new Map<string, Window>();

/** Requests per window, by scope. Generation is the expensive one (model calls and CPU). */
export const LIMITS = {
  auth: { max: 10, ms: 15 * 60_000 },
  generate: { max: 20, ms: 60 * 60_000 },
  explain: { max: 60, ms: 60 * 60_000 },
  trace: { max: 120, ms: 60 * 60_000 },
  write: { max: 300, ms: 60 * 60_000 },
  /** Wrong join codes, per network: a whole school can share one address, so only misses count. */
  "join-miss": { max: 120, ms: 15 * 60_000 },
  answer: { max: 120, ms: 60 * 60_000 },
} as const;

export type Scope = keyof typeof LIMITS;

/** Throws 429 when `key` has used up `scope` in the current window. */
export function hit(scope: Scope, key: string) {
  const { max, ms } = LIMITS[scope];
  const k = scope + ":" + key;
  const t = Date.now();
  const w = windows.get(k);
  if (!w || t - w.start >= ms) {
    windows.set(k, { start: t, count: 1 });
  } else if (++w.count > max) {
    const wait = Math.ceil((w.start + ms - t) / 60_000);
    throw new HttpError(`Too many requests. Try again in ${wait} minute${wait === 1 ? "" : "s"}.`, 429);
  }
  // Keep the map small: drop finished windows now and then.
  if (windows.size > 5000) for (const [key2, v] of windows) if (t - v.start >= LIMITS[key2.split(":")[0] as Scope].ms) windows.delete(key2);
}

/** A per-client key when there is no browser identity yet (sign-in): a hash of the forwarded IP. */
export async function clientKey(): Promise<string> {
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "local";
  return createHash("sha256").update("slate-rl:" + ip).digest("base64url").slice(0, 16);
}

/** Tests. */
export function resetLimits() {
  windows.clear();
}
