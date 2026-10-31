/**
 * Trace storage: one JSON file per trace under DATA_DIR/traces, the same
 * pattern as lessons (lib/store.ts): atomic writes, updates serialized per
 * trace, an in-memory index (owner and share token) rebuilt from disk once.
 *
 * Sharing: a trace is private until its owner shares it. Sharing mints a
 * random token, separate from the trace id; the public page is reached only
 * through that token, so revoking (or re-minting) it kills the old link.
 */
import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { DATA_DIR } from "../store";
import type { Record_ } from "./skills";
import type { Diagnosis, Practice, TraceInput } from "./schema";

const DIR = path.join(DATA_DIR, "traces");
const ID = /^[A-Za-z0-9_-]{12}$/;
const TOKEN = /^[A-Za-z0-9_-]{16}$/;

export type PracticeAttempt = { answer: string; correct: boolean; misconception: { id: string; title: string } | null; hints: number; at: string };

export type TraceRecord = {
  id: string;
  owner: string;
  createdAt: string;
  updatedAt: string;
  input: TraceInput;
  diagnosis: Diagnosis;
  /** Practice problems offered, in order, each with the learner's attempts. */
  practice: { problem: Practice; attempts: PracticeAttempt[]; revealed?: boolean }[];
  feedback: { helped: "yes" | "partly" | "no"; diagnosisRight: "yes" | "no" | "unsure" | null; unclear: string; at: string } | null;
  share: { mode: "private" | "unlisted" | "public"; token: string | null; includeAttempt: boolean; at: string | null };
  /** A lesson made from this trace, if any. */
  lessonId: string | null;
};

export class TraceNotFound extends Error {}

export const newTraceId = () => randomBytes(9).toString("base64url");
const newToken = () => randomBytes(12).toString("base64url");

function file(id: string) {
  if (!ID.test(id)) throw new TraceNotFound("bad trace id");
  return path.join(DIR, id + ".json");
}

async function writeAtomic(target: string, data: string) {
  await fs.mkdir(path.dirname(target), { recursive: true });
  const tmp = target + "." + randomBytes(4).toString("hex") + ".tmp";
  await fs.writeFile(tmp, data, "utf8");
  await fs.rename(tmp, target);
}

const chains = new Map<string, Promise<unknown>>();
function serialized<T>(id: string, fn: () => Promise<T>): Promise<T> {
  const prev = chains.get(id) ?? Promise.resolve();
  const run = prev.then(fn, fn);
  const tail = run.catch(() => undefined);
  chains.set(id, tail);
  void tail.then(() => chains.get(id) === tail && chains.delete(id));
  return run;
}

type IndexEntry = { owner: string; token: string | null; mode: TraceRecord["share"]["mode"]; updatedAt: string };
const g = globalThis as unknown as { __slateTraceIndex?: Map<string, IndexEntry> | null };

async function index(): Promise<Map<string, IndexEntry>> {
  if (g.__slateTraceIndex) return g.__slateTraceIndex;
  const next = new Map<string, IndexEntry>();
  await fs.mkdir(DIR, { recursive: true });
  for (const name of await fs.readdir(DIR)) {
    if (!name.endsWith(".json")) continue;
    try {
      const t = JSON.parse(await fs.readFile(path.join(DIR, name), "utf8")) as TraceRecord;
      next.set(t.id, entry(t));
    } catch {
      /* a half-written file: ignored */
    }
  }
  g.__slateTraceIndex = next;
  return next;
}

const entry = (t: TraceRecord): IndexEntry => ({ owner: t.owner, token: t.share.token, mode: t.share.mode, updatedAt: t.updatedAt });

export async function create(owner: string, input: TraceInput, diagnosis: Diagnosis): Promise<TraceRecord> {
  const now = new Date().toISOString();
  const t: TraceRecord = {
    id: newTraceId(), owner, createdAt: now, updatedAt: now, input, diagnosis,
    practice: diagnosis.practice ? [{ problem: diagnosis.practice, attempts: [] }] : [],
    feedback: null, share: { mode: "private", token: null, includeAttempt: false, at: null }, lessonId: null,
  };
  await writeAtomic(file(t.id), JSON.stringify(t));
  (await index()).set(t.id, entry(t));
  return t;
}

export async function read(id: string): Promise<TraceRecord> {
  try {
    return JSON.parse(await fs.readFile(file(id), "utf8")) as TraceRecord;
  } catch (e: any) {
    if (e instanceof TraceNotFound || e?.code === "ENOENT") throw new TraceNotFound("no such trace");
    throw e;
  }
}

export function update(id: string, fn: (t: TraceRecord) => TraceRecord | void): Promise<TraceRecord> {
  return serialized(id, async () => {
    const current = await read(id);
    // `fn` may edit the draft in place (returning nothing) or return a new record.
    const draft = structuredClone(current);
    const next = fn(draft) ?? draft;
    next.id = current.id;
    next.owner = current.owner;
    next.updatedAt = new Date().toISOString();
    await writeAtomic(file(id), JSON.stringify(next));
    (await index()).set(id, entry(next));
    return next;
  });
}

export async function remove(id: string) {
  await serialized(id, async () => {
    await fs.rm(file(id), { force: true });
    (await index()).delete(id);
  });
}

export async function listFor(owner: string | string[], limit = 200): Promise<TraceRecord[]> {
  const owners = new Set(Array.isArray(owner) ? owner : [owner]);
  const ids = [...(await index()).entries()]
    .filter(([, e]) => owners.has(e.owner))
    .sort((a, b) => b[1].updatedAt.localeCompare(a[1].updatedAt))
    .slice(0, limit)
    .map(([id]) => id);
  return (await Promise.all(ids.map((id) => read(id).catch(() => null)))).filter((t): t is TraceRecord => Boolean(t));
}

/** A shared trace by its token; null when the token is unknown or revoked. */
export async function byToken(token: string): Promise<TraceRecord | null> {
  if (!TOKEN.test(token)) return null;
  for (const [id, e] of await index()) {
    if (e.token === token && e.mode !== "private") return read(id).catch(() => null);
  }
  return null;
}

/** Public traces, for the sitemap. Unlisted ones are never listed. */
export async function publicTraces(): Promise<{ token: string; updatedAt: string }[]> {
  return [...(await index()).values()].filter((e) => e.mode === "public" && e.token).map((e) => ({ token: e.token!, updatedAt: e.updatedAt }));
}

/** Change sharing. Going private clears the token; `rotate` mints a new one (the old link dies). */
export function setShare(id: string, mode: TraceRecord["share"]["mode"], opts: { includeAttempt?: boolean; rotate?: boolean } = {}) {
  return update(id, (t) => {
    t.share.mode = mode;
    if (mode === "private") t.share.token = null;
    else if (!t.share.token || opts.rotate) t.share.token = newToken();
    if (opts.includeAttempt !== undefined) t.share.includeAttempt = opts.includeAttempt;
    t.share.at = mode === "private" ? null : new Date().toISOString();
  });
}

/** Everything a learner has shown on their own, for skills and recommendations. */
export function recordsOf(traces: TraceRecord[]): Record_[] {
  const out: Record_[] = [];
  for (const t of traces) {
    const d = t.diagnosis;
    const skill = d.objective?.id;
    // Their own working counts when it was complete enough to judge.
    if (skill && (d.status === "correct" || d.status === "error")) {
      out.push({ skill, at: t.createdAt, correct: d.status === "correct", problem: d.headline, misconception: d.misconception ? { id: d.misconception.id, title: d.misconception.title } : null, source: "working", traceId: t.id });
    }
    for (const p of t.practice) {
      for (const a of p.attempts) {
        out.push({ skill: p.problem.objective, at: a.at, correct: a.correct, problem: p.problem.latex, misconception: a.misconception, source: "practice", traceId: t.id });
      }
    }
  }
  return out;
}

/** Remove every trace of an owner (privacy: "delete my data"). */
export async function removeAllFor(owner: string | string[]) {
  for (const t of await listFor(owner, 100_000)) await remove(t.id);
}
