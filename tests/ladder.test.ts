import { describe, expect, it } from "vitest";
import { errorSignature } from "@/lib/pipeline";

describe("errorSignature (recognising the same error again)", () => {
  it("names the exception, ignoring numbers that vary between attempts", () => {
    const a = "Scene1 failed:\nTraceback (most recent call last):\n  File \"scene.py\", line 112\nValueError: operands could not be broadcast together with shapes (76,3) (80,3)";
    const b = "Scene1 failed:\nTraceback (most recent call last):\n  File \"scene.py\", line 98\nValueError: operands could not be broadcast together with shapes (12,3) (16,3)";
    expect(errorSignature(a)).toBe(errorSignature(b));
    expect(errorSignature(a)).toMatch(/^ValueError: operands could not be broadcast/);
  });

  it("tells different errors apart", () => {
    expect(errorSignature("NameError: name 'grad' is not defined")).not.toBe(errorSignature("NameError: name 'axes' is not defined"));
  });

  it("treats every too-heavy verdict as one error, whatever the numbers", () => {
    const one = "Scene1 failed:\nTOO HEAVY TO RENDER IN TIME: 48s of 3D animation is predicted to take ~223s";
    const two = "Scene1 failed:\nTOO HEAVY TO RENDER IN TIME: 30s of 3D animation is predicted to take ~140s";
    expect(errorSignature(one)).toBe(errorSignature(two));
  });

  it("recognises a render timeout", () => {
    expect(errorSignature("Scene1 took longer than 180s (too slow: ...)")).toMatch(/^Scene# took longer than #s/);
  });
});
