import { describe, expect, it } from "vitest";
import { validateInteractive } from "@/lib/interactive";
import { checkPlan } from "@/lib/math/checks";
import { coerceInteractive, parsePlan, SCHEMA_VERSION } from "@/lib/schema";

describe("scene specification", () => {
  it("upgrades a version-1 plan (no derivation, no interactive) on read", () => {
    const v1 = { title: "T", story: "S", scenes: [{ id: 1, goal: "g", equations: ["x^2"] }] };
    const plan = parsePlan(v1);
    expect(plan.schemaVersion).toBe(SCHEMA_VERSION);
    expect(plan.scenes[0].derivation).toEqual([]);
    expect(plan.scenes[0].interactive).toBeNull();
  });

  it("puts every derivation step on screen (in equations) so video and panel agree", () => {
    const plan = parsePlan({
      title: "T",
      story: "S",
      scenes: [{ id: 1, goal: "g", equations: [], derivation: ["(1+h)^2", { latex: "1 + 2h + h^2", relation: "equals", why: "expand" }] }],
    });
    expect(plan.scenes[0].equations).toEqual(["(1+h)^2", "1 + 2h + h^2"]);
    expect(plan.scenes[0].derivation[0].relation).toBe("start");
  });

  it("drops a malformed interactive spec instead of failing the plan", () => {
    expect(coerceInteractive({ kind: "hologram" })).toBeNull();
    expect(coerceInteractive({ kind: "function", expr: "x^2", params: [{ name: "bad name", min: 0, max: 1 }] })?.params).toEqual([]);
  });
});

describe("interactive models", () => {
  const fn = (over: object) =>
    coerceInteractive({ kind: "function", expr: "a*x^2", params: [{ name: "a", min: -2, max: 2, value: 1, step: 0.1 }], x: [-3, 3], point: "a", tangent: true, ...over })!;

  it("accepts a model that evaluates across its range", () => {
    const v = validateInteractive(fn({}));
    expect(v.ok).toBe(true);
  });

  it("rejects names the model does not define", () => {
    const v = validateInteractive(fn({ expr: "a*x^2 + c" }));
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.reason).toMatch(/unknown name 'c'/);
  });

  it("rejects a curve undefined over most of its range", () => {
    const v = validateInteractive(fn({ expr: "sqrt(x - 2.5)", params: [], point: "" }));
    expect(v.ok).toBe(false);
  });

  it("removes a broken model from the plan and says so in Math Checks", () => {
    const plan = parsePlan({
      title: "T",
      story: "S",
      scenes: [{ id: 1, goal: "g", interactive: { kind: "function", expr: "x^^2", x: [0, 1] } }],
    });
    const { plan: checked, checks } = checkPlan(plan);
    expect(checked.scenes[0].interactive).toBeNull();
    expect(checks.find((c) => c.kind === "interactive")?.status).toBe("failed");
  });

  it("validates a matrix model", () => {
    const m = coerceInteractive({
      kind: "matrix",
      params: [{ name: "k", min: 0, max: 3, value: 1, step: 0.1 }],
      matrix: ["k", "1", "0", "1"],
    })!;
    expect(validateInteractive(m).ok).toBe(true);
  });
});
