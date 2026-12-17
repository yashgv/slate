/**
 * Lesson storage: one folder per lesson under DATA_DIR, holding lesson.json
 * and its files (the video, key frames, attachments, alternative clips).
 *
 * Plain files, not a database: one web process on one small machine, a few
 * hundred lessons. Writes are atomic (temp file + rename) and serialized per
 * lesson, so a poll never reads half a file and two operations never
 * interleave their updates. Storage is capped (MAX_LESSONS, MAX_STORAGE_MB):
 * the oldest finished lessons go first.
 */
import { randomBytes } from "node:crypto";
import { createWriteStream } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { BUSY, FILE_NAME, LESSON_ID, summarizeLesson, type Lesson, type LessonSummary } from "./lesson";
import { log } from "./log";

export const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(process.cwd(), ".data"));
const LESSONS = path.join(DATA_DIR, "lessons");
const MAX_LESSONS = Number(process.env.MAX_LESSONS || 300);
const MAX_BYTES = Number(process.env.MAX_STORAGE_MB || 3000) * 1_048_576;

export class NotFound extends Error {}

function dir(id: string) {
  if (!LESSON_ID.test(id)) throw new NotFound("bad lesson id");
  return path.join(LESSONS, id);
}

export function filePath(id: string, name: string) {
  if (!FILE_NAME.test(name) || name.includes("..")) throw new NotFound("bad file name");
  return path.join(dir(id), name);
}

export function newId() {
  return randomBytes(9).toString("base64url");
}

async function writeAtomic(file: string, data: string) {
  const tmp = file + "." + randomBytes(4).toString("hex") + ".tmp";
  await fs.writeFile(tmp, data, "utf8");
  await fs.rename(tmp, file);
}

// ---- per-lesson serialization ---------------------------------------------

const chains = new Map<string, Promise<unknown>>();

function serialized<T>(id: string, fn: () => Promise<T>): Promise<T> {
  const prev = chains.get(id) ?? Promise.resolve();
  const run = prev.then(fn, fn);
  const tail = run.catch(() => undefined);
  chains.set(id, tail);
  tail.then(() => {
    if (chains.get(id) === tail) chains.delete(id);
  });
  return run;
}

// ---- index (summaries in memory, rebuilt from disk once) -------------------

let index: Map<string, { owner: string; summary: LessonSummary; busy: boolean }> | null = null;

async function loadIndex() {
  if (index) return index;
  const next = new Map<string, { owner: string; summary: LessonSummary; busy: boolean }>();
  await fs.mkdir(LESSONS, { recursive: true });
  for (const id of await fs.readdir(LESSONS)) {
    if (!LESSON_ID.test(id)) continue;
    try {
      const l = JSON.parse(await fs.readFile(path.join(LESSONS, id, "lesson.json"), "utf8")) as Lesson;
      next.set(id, { owner: l.owner, summary: summarizeLesson(l), busy: BUSY.includes(l.status) });
    } catch {
      /* half-created folder: ignored, and pruned below */
    }
  }
  index = next;
  return index;
}

function remember(l: Lesson) {
  index?.set(l.id, { owner: l.owner, summary: summarizeLesson(l), busy: BUSY.includes(l.status) });
}

// ---- CRUD --------------------------------------------------------------------

export async function create(lesson: Lesson): Promise<Lesson> {
  await loadIndex();
  await fs.mkdir(dir(lesson.id), { recursive: true });
  await writeAtomic(path.join(dir(lesson.id), "lesson.json"), JSON.stringify(lesson));
  remember(lesson);
  void prune();
  return lesson;
}

export async function read(id: string): Promise<Lesson> {
  try {
    return JSON.parse(await fs.readFile(path.join(dir(id), "lesson.json"), "utf8")) as Lesson;
  } catch (e: any) {
    if (e instanceof NotFound || e?.code === "ENOENT") throw new NotFound("no such lesson");
    throw e;
  }
}

/**
 * Read-modify-write under the lesson's lock. `fn` returns the new lesson (or
 * mutates and returns the one it got). Returns what was written.
 */
export function update(id: string, fn: (l: Lesson) => Lesson | Promise<Lesson>): Promise<Lesson> {
  return serialized(id, async () => {
    const current = await read(id);
    const next = await fn(structuredClone(current));
    next.id = current.id;
    next.owner = current.owner;
    next.updatedAt = new Date().toISOString();
    await writeAtomic(path.join(dir(id), "lesson.json"), JSON.stringify(next));
    remember(next);
    return next;
  });
}

export async function remove(id: string) {
  await serialized(id, async () => {
    await fs.rm(dir(id), { recursive: true, force: true });
    index?.delete(id);
  });
}

/** Lessons of one browser identity, or of all of a signed-in user's identities. */
export async function list(owner: string | string[], limit = 50): Promise<LessonSummary[]> {
  const idx = await loadIndex();
  const owners = new Set(Array.isArray(owner) ? owner : [owner]);
  return [...idx.values()]
    .filter((e) => owners.has(e.owner))
    .map((e) => e.summary)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, limit);
}

// ---- files -------------------------------------------------------------------

export async function writeJson(id: string, name: string, data: unknown) {
  await writeAtomic(filePath(id, name), JSON.stringify(data));
}

export async function readJson<T>(id: string, name: string): Promise<T | null> {
  try {
    return JSON.parse(await fs.readFile(filePath(id, name), "utf8")) as T;
  } catch {
    return null;
  }
}

/** Stream a response body to a lesson file. Returns its size in bytes. */
export async function saveStream(id: string, name: string, body: ReadableStream<Uint8Array>): Promise<number> {
  const dest = filePath(id, name);
  const tmp = dest + "." + randomBytes(4).toString("hex") + ".tmp";
  await pipeline(Readable.fromWeb(body as any), createWriteStream(tmp));
  await fs.rename(tmp, dest);
  return (await fs.stat(dest)).size;
}

export async function stat(id: string, name: string) {
  try {
    const s = await fs.stat(filePath(id, name));
    return s.isFile() ? s : null;
  } catch {
    return null;
  }
}

// ---- limits ------------------------------------------------------------------

async function folderBytes(folder: string): Promise<number> {
  let total = 0;
  for (const f of await fs.readdir(folder, { withFileTypes: true }).catch(() => [])) {
    if (f.isFile()) total += (await fs.stat(path.join(folder, f.name)).catch(() => ({ size: 0 }))).size;
  }
  return total;
}

let running: Promise<void> | null = null;
let again = false;

/**
 * Drop the oldest finished lessons until under MAX_LESSONS and
 * MAX_STORAGE_MB. Never a busy one. A call made while a pass is running
 * schedules one more pass (it may have been made for a lesson the running
 * pass did not see) and resolves when that is done.
 */
export function prune(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    try {
      do {
        again = false;
        await pruneOnce();
      } while (again);
    } finally {
      running = null;
    }
  })();
  return running;
}

async function pruneOnce() {
  try {
    const idx = await loadIndex();
    // Lessons with a live share link (the gallery, links people hold) go last, oldest first within each group.
    let shared = (_id: string) => false;
    try {
      const [{ dbOpen }, { hasActiveShare }] = await Promise.all([import("./db"), import("./shares")]);
      if (dbOpen()) shared = (id) => hasActiveShare({ type: "lesson", id });
    } catch {
      /* no database: plain oldest-first */
    }
    const isShared = new Map([...idx.keys()].map((id) => [id, shared(id)]));
    const all = [...idx.entries()].sort(
      (a, b) => Number(isShared.get(a[0])) - Number(isShared.get(b[0])) || a[1].summary.updatedAt.localeCompare(b[1].summary.updatedAt),
    );
    const sizes = new Map<string, number>();
    let total = 0;
    for (const [id] of all) {
      const b = await folderBytes(path.join(LESSONS, id));
      sizes.set(id, b);
      total += b;
    }
    let count = all.length;
    for (const [id, e] of all) {
      if (count <= MAX_LESSONS && total <= MAX_BYTES) break;
      if (e.busy) continue;
      await remove(id);
      log.info("store.pruned", { lesson: id, bytes: sizes.get(id) });
      total -= sizes.get(id) ?? 0;
      count--;
    }
    // Folders without a readable lesson.json (a crash mid-create).
    for (const name of await fs.readdir(LESSONS)) {
      if (LESSON_ID.test(name) && !idx.has(name)) {
        const age = Date.now() - (await fs.stat(path.join(LESSONS, name))).mtimeMs;
        if (age > 3_600_000) await fs.rm(path.join(LESSONS, name), { recursive: true, force: true });
      }
    }
  } catch (e: any) {
    log.warn("store.prune_failed", { error: e?.message });
  }
}
