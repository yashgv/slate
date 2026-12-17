import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Lesson } from "@/lib/lesson";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "slate-store-"));
process.env.DATA_DIR = dir;
process.env.MAX_LESSONS = "3";

// Imported after DATA_DIR is set: the store reads it at load.
const store = await import("@/lib/store");

function lesson(owner: string, prompt: string): Lesson {
  const now = new Date().toISOString();
  return {
    id: store.newId(), owner, createdAt: now, updatedAt: now, shared: false, prompt,
    options: { aspect: "16:9", quality: "preview", seconds: 30, preset: "slate", level: "undergrad", space: "auto", approach: "intuition" },
    attachments: [], status: "planned", stage: "", error: null, log: [], brief: null, plan: null, planModel: null,
    code: null, codeModel: null, checks: [], review: null, video: null, segments: [], frames: [], skipped: [], stale: false,
    branches: [], quiz: null, attempts: [],
  };
}

describe("store", () => {
  beforeAll(() => fs.mkdirSync(dir, { recursive: true }));
  afterAll(async () => {
    (await import("@/lib/db")).resetDb();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("creates, reads and lists lessons per owner", async () => {
    const a = await store.create(lesson("owner-a", "derivatives"));
    await store.create(lesson("owner-b", "integrals"));
    expect((await store.read(a.id)).prompt).toBe("derivatives");
    expect((await store.list("owner-a")).map((l) => l.id)).toEqual([a.id]);
  });

  it("serializes concurrent updates (no lost writes)", async () => {
    const l = await store.create(lesson("owner-c", "limits"));
    await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        store.update(l.id, (x) => {
          x.log = [...x.log, { at: "", stage: "event " + i }];
          return x;
        }),
      ),
    );
    expect((await store.read(l.id)).log).toHaveLength(20);
  });

  it("never lets an update change the owner or id", async () => {
    const l = await store.create(lesson("owner-d", "series"));
    await store.update(l.id, (x) => ({ ...x, owner: "attacker", id: "AAAAAAAAAAAA" }));
    const back = await store.read(l.id);
    expect(back.owner).toBe("owner-d");
    expect(back.id).toBe(l.id);
  });

  it("rejects ids and file names that could escape the data folder", async () => {
    await expect(store.read("../../etc/pa")).rejects.toBeInstanceOf(store.NotFound);
    expect(() => store.filePath("abcdefghijkl", "../lesson.json")).toThrow();
    expect(() => store.filePath("abcdefghijkl", "a/b.mp4")).toThrow();
  });

  it("prunes the oldest finished lessons past MAX_LESSONS, never a busy one", async () => {
    const busy = lesson("owner-e", "busy");
    busy.status = "rendering";
    busy.updatedAt = "2000-01-01T00:00:00.000Z";
    await store.create(busy);
    await store.prune();
    const all = fs.readdirSync(path.join(dir, "lessons")).filter((f) => /^[A-Za-z0-9_-]{12}$/.test(f));
    expect(all.length).toBeLessThanOrEqual(3);
    expect(all).toContain(busy.id);
  });

  it("prunes lessons nobody can open before shared ones (the gallery, links people hold)", async () => {
    const { getDb } = await import("@/lib/db");
    const { createShare } = await import("@/lib/shares");
    getDb();
    const old = lesson("owner-f", "old but public");
    old.updatedAt = "2000-01-01T00:00:00.000Z";
    await store.create(old);
    createShare("owner-f", { type: "lesson", id: old.id }, { mode: "public" });
    for (let i = 0; i < 4; i++) await store.create(lesson("owner-g", "newer, private " + i));
    await store.prune();
    const all = fs.readdirSync(path.join(dir, "lessons")).filter((f) => /^[A-Za-z0-9_-]{12}$/.test(f));
    expect(all.length).toBeLessThanOrEqual(3);
    expect(all).toContain(old.id);
  });
});
