import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "slate-art-"));
const { cacheGet, cachePut, canonical, hashOf, once } = await import("@/lib/artifacts");

describe("content hashes", () => {
  it("ignore key order and undefined fields", () => {
    expect(canonical({ b: 1, a: { d: 2, c: undefined } })).toBe(canonical({ a: { d: 2 }, b: 1 }));
    expect(hashOf({ x: 1, y: [1, 2] })).toBe(hashOf({ y: [1, 2], x: 1 }));
  });

  it("change with any input", () => {
    const base = hashOf("plan", 1, "derivative of x^2", { level: "school" });
    expect(hashOf("plan", 2, "derivative of x^2", { level: "school" })).not.toBe(base);
    expect(hashOf("plan", 1, "derivative of x^3", { level: "school" })).not.toBe(base);
    expect(hashOf("plan", 1, "derivative of x^2", { level: "undergrad" })).not.toBe(base);
    // Array order is meaning (scene order), so it counts.
    expect(hashOf([1, 2])).not.toBe(hashOf([2, 1]));
  });
});

describe("artifact cache", () => {
  beforeAll(() => fs.mkdirSync(process.env.DATA_DIR!, { recursive: true }));

  it("round-trips a value and misses cleanly", async () => {
    const key = hashOf("k1");
    expect(await cacheGet("plan", key)).toBeNull();
    await cachePut("plan", key, { plan: { title: "t" } });
    expect(await cacheGet("plan", key)).toEqual({ plan: { title: "t" } });
  });

  it("refuses keys that are not hashes (no path tricks)", async () => {
    expect(await cacheGet("plan", "../../etc/passwd")).toBeNull();
  });

  it("leaves no temp files behind", async () => {
    await cachePut("code", hashOf("k2"), { code: "x" });
    const files = fs.readdirSync(path.join(process.env.DATA_DIR!, "cache", "code"));
    expect(files.every((f) => f.endsWith(".json"))).toBe(true);
  });
});

describe("once (in-flight de-duplication)", () => {
  it("runs one computation for concurrent callers of the same key", async () => {
    let runs = 0;
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const fn = async () => {
      runs++;
      await gate;
      return "plan";
    };
    const a = once("plan", hashOf("same"), fn);
    const b = once("plan", hashOf("same"), fn);
    expect([a.shared, b.shared]).toEqual([false, true]);
    release();
    expect(await Promise.all([a.promise, b.promise])).toEqual(["plan", "plan"]);
    expect(runs).toBe(1);
    // Settled: the next caller computes afresh.
    const c = once("plan", hashOf("same"), fn);
    expect(c.shared).toBe(false);
    await c.promise;
    expect(runs).toBe(2);
  });

  it("keeps different keys independent", () => {
    const a = once("plan", hashOf("one"), async () => 1);
    const b = once("plan", hashOf("two"), async () => 2);
    expect(b.shared).toBe(false);
    return Promise.all([a.promise, b.promise]);
  });
});
