import { describe, expect, it } from "vitest";
import { classifyFailure, scaleHeavyScene, TRANSIENT } from "@/lib/failures";

describe("classifyFailure", () => {
  const cases: [string, string][] = [
    ["Scene1 failed:\nTOO HEAVY TO RENDER IN TIME: 30s of 3D animation is predicted to take ~223s", "too_heavy"],
    ["Scene2 took longer than 180s (too slow: ...)", "timeout"],
    ["Script rejected by the sandbox: line 3: import of 'os' is not allowed", "sandbox"],
    ["Scene1 failed:\n  File \"scene.py\", line 4\nSyntaxError: invalid syntax", "syntax"],
    ["Scene1 failed:\nValueError: latex error converting to dvi. See log output above", "latex"],
    ["Scene1 failed:\nMISSING OUTPUT: manim exited cleanly but wrote no usable video file.", "missing_output"],
    ["ffmpeg could not join the scenes:\n...", "assembly"],
    ["Cannot reach the renderer at http://renderer:8000: fetch failed", "renderer_unavailable"],
    ["The renderer no longer knows this job (it may have restarted).", "renderer_unavailable"],
    ["Scene1 failed:\nTraceback (most recent call last):\nNameError: name 'grad' is not defined", "runtime"],
    ["something odd", "unknown"],
  ];
  for (const [error, kind] of cases) {
    it(kind + ": " + error.split("\n").pop()!.slice(0, 50), () => expect(classifyFailure(error)).toBe(kind));
  }

  it("treats only infrastructure failures as transient", () => {
    expect([...TRANSIENT]).toEqual(["renderer_unavailable"]);
  });
});

describe("scaleHeavyScene (the deterministic fix for a too-heavy scene)", () => {
  const block = "class Scene1(StudioScene):\n    def construct(self):\n        self.wait(10)\n\n\n";
  const verdict = (has: number, fits: number) =>
    `Scene1 failed:\nTOO HEAVY TO RENDER IN TIME: ${has}s of animation is predicted to take ~200s on this server ` +
    `(limit 180s; each second of animation costs ~5.0s). Cut the scene to at most ${fits}s of animation in total`;

  it("shrinks the scene to fit under the predicted limit, with headroom", () => {
    const fix = scaleHeavyScene(block, verdict(20, 15))!;
    expect(fix.scale).toBe(0.67); // 15/20 * 0.9, rounded down
    expect(fix.code).toContain("class Scene1(StudioScene):\n    time_scale = 0.67");
    expect(fix.code).toContain("self.wait(10)");
  });

  it("leaves a deep cut to the model: past half length a scene reads as rushed", () => {
    expect(scaleHeavyScene(block, verdict(40, 10))).toBeNull();
  });

  it("scales a scene only once", () => {
    const once = scaleHeavyScene(block, verdict(20, 15))!.code;
    expect(scaleHeavyScene(once, verdict(20, 15))).toBeNull();
  });

  it("shortens a real timeout by a fixed factor", () => {
    expect(scaleHeavyScene(block, "Scene1 took longer than 600s (too slow ...)")?.scale).toBe(0.6);
  });

  it("does nothing for an ordinary crash", () => {
    expect(scaleHeavyScene(block, "Scene1 failed:\nNameError: name 'x' is not defined")).toBeNull();
  });
});
