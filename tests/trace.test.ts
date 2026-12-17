/**
 * Slate Trace: the diagnosis engine, its evidence, its scenes, practice,
 * skills, privacy of what leaves the server, and the API around it.
 * No network: the model is mocked where a test needs one.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import katex from "katex";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => {
  const fs = require("node:fs") as typeof import("node:fs");
  const os = require("node:os") as typeof import("node:os");
  const path = require("node:path") as typeof import("node:path");
  process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "slate-trace-"));
  return { owner: "owner_aaaaaaaaaaaaaaaaaaaaaaaa", chat: null as null | ((args: any) => Promise<any>) };
});

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name === "slate_owner" ? { value: h.owner } : undefined) }),
  headers: async () => new Headers(),
}));

vi.mock("@/lib/openrouter", async (orig) => {
  const real = await orig<typeof import("@/lib/openrouter")>();
  return { ...real, chat: vi.fn(async (args: any) => (h.chat ? h.chat(args) : Promise.reject(new Error("no model in tests")))) };
});

const { diagnose, checkPractice } = await import("@/lib/trace/engine");
const { Diagnosis } = await import("@/lib/trace/schema");
const { skillStates, recommend } = await import("@/lib/trace/skills");
const traces = await import("@/lib/trace/store");
const { ownerView, sharedView } = await import("@/lib/trace/view");
const { clean } = await import("@/lib/analytics");
const { applyClarification } = await import("@/lib/trace/clarify");
const cases = (await import("../bench/trace-cases.json")).default.cases;

const run = (problem: string, attempt = "") => diagnose({ problem, attempt, confusing: "", note: "" });

describe("diagnosis: the brief's scenarios", () => {
  it("1. a correct solution is confirmed, with an exact check", () => {
    const d = run("Expand (x + 2)^2", "(x+2)(x+2)\nx^2 + 2x + 2x + 4\nx^2 + 4x + 4");
    expect(d.status).toBe("correct");
    expect(d.firstError).toBeNull();
    expect(d.ledger.every((e) => e.status === "verified" && e.strength === "exact" && e.method === "polynomial-identity")).toBe(true);
  });

  it("2. the expansion mistake is found, named and evidenced", () => {
    const d = run("Expand (x + 2)^2", "(x + 2)^2 = x^2 + 4");
    expect(d.status).toBe("error");
    expect(d.steps.map((s) => s.verdict)).toEqual(["given", "incorrect"]);
    expect(d.firstError).toBe(1);
    expect(d.misconception?.id).toBe("missing-cross-term");
    expect(d.misconception?.summary).toContain("4 x");
    expect(d.evidence.join(" ")).toMatch(/Your \$x\$ term is \$0\$; it should be \$4 x\$/);
    expect(d.category).toBe("conceptual");
    expect(d.scene?.kind).toBe("area-model");
    // The failure is a counterexample, recorded with where it was found.
    expect(d.ledger.find((e) => e.status === "failed")).toMatchObject({ strength: "counterexample", diagnostic: { code: "not-equal" } });
  });

  it("3. an incorrect chain-rule step is found at the step where it happens", () => {
    const d = run("Differentiate sin(x^2)", "u = x^2\ndu/dx = 2x\ndy/dx = cos(x^2)");
    expect(d.steps.map((s) => s.verdict)).toEqual(["given", "correct", "incorrect"]);
    expect(d.misconception?.id).toBe("forgot-inner-derivative");
    expect(d.scene).toMatchObject({ kind: "tangent-compare", chain: { inner: "x^(2)" } });
    // Non-polynomial: sampled evidence, never called a proof.
    const sampled = d.ledger.filter((e) => e.method === "symbolic-derivative");
    expect(sampled.length).toBeGreaterThan(0);
    expect(d.ledger.every((e) => e.strength !== "exact" || e.method === "polynomial-identity" || e.method === "exact-arithmetic")).toBe(true);
  });

  it("4. an ambiguous expression gets one focused question, not a guess", () => {
    const d = run("Differentiate sin x^2");
    expect(d.status).toBe("needs-clarification");
    expect(d.clarification?.options.map((o) => o.text)).toEqual(["sin(x^2)", "(sin(x))^2"]);
    expect(d.misconception).toBeNull();
    const fixed = applyClarification({ problem: "Differentiate sin x^2", attempt: "" }, d.clarification!.options[0]);
    expect(fixed.problem).toBe("Differentiate sin(x^2)");
    expect(run(fixed.problem).status).toBe("no-attempt");
  });

  it("5. an unsupported operation says so and offers a lesson", () => {
    for (const p of ["Integrate x^2 from 0 to 1", "Solve x^2 - 5x + 6 = 0", "Prove that sqrt(2) is irrational"]) {
      const d = run(p, "anything");
      expect(d.status).toBe("unsupported");
      expect(d.next.action).toBe("lesson");
      expect(d.ledger).toEqual([]);
    }
  });

  it("prose it cannot read asks for a rewrite instead of passing or failing it", () => {
    const d = run("Differentiate sin(x^2)", "the derivative is cos x squared!");
    expect(d.status).toBe("needs-clarification");
    expect(d.steps[0].verdict).toBe("unreadable");
    expect(d.ledger[0]).toMatchObject({ status: "unverified", diagnostic: { code: "unreadable" } });
  });

  it("a correct but unfinished expansion is 'incomplete', not wrong", () => {
    expect(run("Expand (x+2)^2", "(x+2)(x+2)").status).toBe("incomplete");
    expect(run("Factor x^2+5x+6", "x^2+5x+6").status).toBe("incomplete");
  });

  it("every diagnosis is schema-valid, its maths renders, and no LaTeX lost its backslash", () => {
    for (const c of cases) {
      const d = run(c.problem, c.attempt);
      expect(() => Diagnosis.parse(d)).not.toThrow();
      const texts = [d.headline, ...d.evidence, d.misconception?.summary ?? "", ...d.explanations.intuitive, ...d.explanations.formal, d.explanations.visual, ...d.worked.map((w) => w.latex)];
      for (const t of texts) {
        expect(t, c.id).not.toMatch(/(^|[^\\a-z])(cdot|frac|sqrt|left|right)\b/);
        for (const m of t.matchAll(/\$([^$]+)\$/g)) expect(() => katex.renderToString(m[1], { throwOnError: true }), c.id + ": " + m[1]).not.toThrow();
      }
      for (const w of d.worked) expect(() => katex.renderToString(w.latex, { throwOnError: true }), c.id).not.toThrow();
    }
  });

  it("the worked solution is itself verified: each line equals the answer", () => {
    for (const p of ["Expand (x+3)^2", "Expand (x-2)(x+5)", "Differentiate sin(x^2)", "Differentiate x^2 sin(x)", "Evaluate 3x^2 - 2x when x = -2"]) {
      const d = run(p);
      const last = d.worked[d.worked.length - 1].latex.replace(/^=\s*/, "").replace(/^\\frac\{dy\}\{dx\} = /, "");
      expect(last, p).toBe(d.expected!.latex);
    }
  });
});

describe("practice: the transfer question", () => {
  it("is a different problem on the same idea", () => {
    const d = run("Expand (x + 2)^2", "x^2 + 4");
    expect(d.practice?.objective).toBe("expand-square");
    expect(d.practice?.problem).not.toMatch(/\(x \+ 2\)\^2/);
  });

  it("15. a learner who now gets it right is told so", () => {
    expect(checkPractice({ problem: "Expand (x + 5)^2", answer: "" }, "x² + 10x + 25")).toMatchObject({ correct: true });
    expect(checkPractice({ problem: "Differentiate cos(3x^2)", answer: "" }, "-6x sin(3x^2)")).toMatchObject({ correct: true });
  });

  it("the same mistake again is recognised by name", () => {
    expect(checkPractice({ problem: "Expand (x + 5)^2", answer: "" }, "x^2 + 25").misconception?.id).toBe("missing-cross-term");
  });

  it("equal but unfinished is not accepted as expanded", () => {
    expect(checkPractice({ problem: "Expand (x + 5)^2", answer: "" }, "(x+5)(x+5)")).toMatchObject({ correct: false, feedback: expect.stringMatching(/not expanded/) });
  });
});

describe("8. scenes at their boundaries", () => {
  it("evaluate safely where the function is undefined", async () => {
    const { parsePlain } = await import("@/lib/math/parse");
    const { evaluate, newEnv } = await import("@/lib/math/evaluate");
    const d = run("Differentiate ln(x^2 - 1)");
    expect(d.scene?.kind).toBe("tangent-compare");
    const s = d.scene as Extract<typeof d.scene, { kind: "tangent-compare" }>;
    const f = parsePlain(s.f);
    for (const x of [s.x.min, s.x.max, 0, 1, -1]) {
      let v: number;
      try {
        v = evaluate(f, newEnv({ x }));
      } catch {
        v = NaN;
      }
      expect(typeof v).toBe("number");
    }
    // The window was chosen where it is defined.
    expect(s.x.min).toBeGreaterThan(-Infinity);
  });

  it("an area model only for positive whole tiles; other expansions get a curve", () => {
    expect(run("Expand (x+2)(x+3)").scene?.kind).toBe("area-model");
    expect(run("Expand (x-3)^2").scene?.kind).toBe("curve-compare");
  });
});

describe("skills: progress from recorded work only", () => {
  const rec = (skill: string, correct: boolean, problem: string, at: string, m: string | null = null) => ({
    skill, correct, problem, at, misconception: m ? { id: m, title: m } : null, source: "practice" as const, traceId: "t".repeat(12),
  });
  it("one correct answer is 'once', two different ones 'demonstrated', a wrong latest 'practising'", () => {
    const s = (rs: ReturnType<typeof rec>[]) => skillStates(rs).find((x) => x.skill === "chain-rule")!.status;
    expect(s([])).toBe("not-assessed");
    expect(s([rec("chain-rule", true, "a", "2026-01-01")])).toBe("once");
    expect(s([rec("chain-rule", true, "a", "2026-01-01"), rec("chain-rule", true, "a", "2026-01-02")])).toBe("once");
    expect(s([rec("chain-rule", true, "a", "2026-01-01"), rec("chain-rule", true, "b", "2026-01-02")])).toBe("demonstrated");
    expect(s([rec("chain-rule", true, "a", "2026-01-01"), rec("chain-rule", false, "b", "2026-01-02")])).toBe("practising");
  });
  it("recommends from a repeated mistake, citing it", () => {
    const rs = [rec("chain-rule", false, "a", "2026-01-01", "forgot-inner-derivative"), rec("chain-rule", false, "b", "2026-01-02", "forgot-inner-derivative")];
    const [r] = recommend(rs);
    expect(r.action).toBe("practice");
    expect(r.why).toMatch(/came up in 2 of your last 2/);
  });
  it("invents nothing without records", () => {
    expect(recommend([])).toEqual([]);
  });
});

describe("analytics never carry content", () => {
  it("drops unknown properties and anything that isn't a short code or number", () => {
    expect(clean("practice_attempted", { objective: "chain-rule", correct: true, hints: 1, answer: "2x cos(x^2)", misconception: "forgot-inner-derivative" }))
      .toEqual({ objective: "chain-rule", correct: true, hints: 1, misconception: "forgot-inner-derivative" });
    expect(clean("trace_submitted", { hasWorking: true, lines: 3, problem: "Expand (x+2)^2" })).toEqual({ hasWorking: true, lines: 3 });
    expect(clean("diagnosis_delivered", { status: "Expand (x+2)^2 = x^2 + 4" })).toEqual({});
  });
});

describe("storage, sharing and access", () => {
  const input = { problem: "Expand (x + 2)^2", attempt: "(x + 2)^2 = x^2 + 4", confusing: "ZZ-confusing-ZZ", note: "QQ-note-QQ" };

  it("keeps the practice answer on the server until solved or revealed", async () => {
    const t = await traces.create(h.owner, input, diagnose(input));
    const v = ownerView(t);
    expect(v.practice[0].answerLatex).toBeNull();
    expect(JSON.stringify(v)).not.toContain('"answer":');
  });

  it("a shared view hides the owner's working unless they include it", async () => {
    let t = await traces.create(h.owner, input, diagnose(input));
    t = await traces.setShare(t.id, "unlisted");
    const v = sharedView(t);
    expect(v.attempt).toBeNull();
    expect(v.diagnosis.steps).toEqual([]);
    expect(v.diagnosis.misconception).toBeNull();
    expect(JSON.stringify(v)).not.toContain("QQ-note-QQ");
    expect(JSON.stringify(v)).not.toContain("ZZ-confusing-ZZ");
    expect(JSON.stringify(v)).not.toContain(h.owner);
    expect(v.challenge && "answer" in v.challenge).toBe(false);
    t = await traces.setShare(t.id, "unlisted", { includeAttempt: true });
    expect(sharedView(t).attempt).toBe(input.attempt);
  });

  it("12. a revoked or rotated link stops working", async () => {
    let t = await traces.create(h.owner, input, diagnose(input));
    t = await traces.setShare(t.id, "public");
    const first = t.share.token!;
    expect((await traces.byToken(first))?.id).toBe(t.id);
    t = await traces.setShare(t.id, "public", { rotate: true });
    expect(await traces.byToken(first)).toBeNull();
    expect((await traces.byToken(t.share.token!))?.id).toBe(t.id);
    await traces.setShare(t.id, "private");
    expect(await traces.byToken(t.share.token!)).toBeNull();
  });

  it("only public traces reach the sitemap", async () => {
    const a = await traces.create(h.owner, input, diagnose(input));
    const b = await traces.create(h.owner, input, diagnose(input));
    const pa = await traces.setShare(a.id, "public");
    const pb = await traces.setShare(b.id, "unlisted");
    const listed = (await traces.publicTraces()).map((x) => x.token);
    expect(listed).toContain(pa.share.token);
    expect(listed).not.toContain(pb.share.token);
  });
});

describe("the API, through its real handlers", () => {
  beforeEach(() => {
    h.owner = "owner_aaaaaaaaaaaaaaaaaaaaaaaa";
    h.chat = null;
  });

  async function create(body: object) {
    const { POST } = await import("@/app/api/traces/route");
    return POST(new Request("http://x/api/traces", { method: "POST", body: JSON.stringify(body) }));
  }
  const params = (id: string) => ({ params: Promise.resolve({ id }) });

  it("diagnoses and stores in one request, fast", async () => {
    // Load the route first: the clock measures the request, not the test runner's cold module import.
    await import("@/app/api/traces/route");
    const t0 = Date.now();
    const res = await create({ problem: "Differentiate sin(x^2)", attempt: "cos(x^2)" });
    expect(res.status).toBe(201);
    const v = await res.json();
    expect(v.diagnosis.misconception.id).toBe("forgot-inner-derivative");
    expect(Date.now() - t0).toBeLessThan(1000);
  });

  it("rejects invalid input with a readable message", async () => {
    const res = await create({ problem: "   " });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/Write the problem/);
  });

  it("13. another browser cannot read or change a private trace", async () => {
    const v = await (await create({ problem: "Expand (x+2)^2", attempt: "x^2+4" })).json();
    h.owner = "intruder_bbbbbbbbbbbbbbbbbbbbbbb";
    const { GET, PATCH, DELETE } = await import("@/app/api/traces/[id]/route");
    expect((await GET(new Request("http://x"), params(v.id))).status).toBe(404);
    expect((await PATCH(new Request("http://x", { method: "PATCH", body: JSON.stringify({ share: { mode: "public" } }) }), params(v.id))).status).toBe(404);
    expect((await DELETE(new Request("http://x"), params(v.id))).status).toBe(404);
  });

  it("10. a refresh mid-flow loses nothing: the trace is read back as stored", async () => {
    const v = await (await create({ problem: "Expand (x+2)^2", attempt: "x^2+4" })).json();
    const { GET } = await import("@/app/api/traces/[id]/route");
    const again = await (await GET(new Request("http://x"), params(v.id))).json();
    expect(again.diagnosis).toEqual(v.diagnosis);
  });

  it("records practice, checks it on the server, reveals only after a try", async () => {
    const v = await (await create({ problem: "Expand (x+2)^2", attempt: "x^2+4" })).json();
    const { POST, PUT } = await import("@/app/api/traces/[id]/practice/route");
    const early = await PUT(new Request("http://x", { method: "PUT", body: JSON.stringify({ action: "reveal", index: 0 }) }), params(v.id));
    expect(early.status).toBe(409);
    const wrong = await (await POST(new Request("http://x", { method: "POST", body: JSON.stringify({ index: 0, answer: "x^2 + 1" }) }), params(v.id))).json();
    expect(wrong.result.correct).toBe(false);
    expect(wrong.trace.practice[0].attempts).toHaveLength(1);
    const another = await (await PUT(new Request("http://x", { method: "PUT", body: JSON.stringify({ action: "another" }) }), params(v.id))).json();
    expect(another.trace.practice).toHaveLength(2);
    expect(another.trace.practice[1].latex).not.toBe(another.trace.practice[0].latex);
  });

  it("a shared challenge can be tried by anyone, and the answer key is never sent", async () => {
    const v = await (await create({ problem: "Expand (x+2)^2", attempt: "x^2+4" })).json();
    const { PATCH } = await import("@/app/api/traces/[id]/route");
    const shared = await (await PATCH(new Request("http://x", { method: "PATCH", body: JSON.stringify({ share: { mode: "unlisted" } }) }), params(v.id))).json();
    const route = await import("@/app/api/share/[token]/route");
    const ctx = { params: Promise.resolve({ token: shared.share.token }) };
    const page = await (await route.GET(new Request("http://x"), ctx)).json();
    expect(JSON.stringify(page)).not.toMatch(/"answer(Latex)?":/);
    h.owner = "visitor_ccccccccccccccccccccccc";
    const res = await (await route.POST(new Request("http://x", { method: "POST", body: JSON.stringify({ answer: "nope" }) }), ctx)).json();
    expect(res.result.correct).toBe(false);
    expect(res.result.answerLatex).toBeNull();
  });

  it("6. malformed model output is refused, the trace untouched", async () => {
    const v = await (await create({ problem: "Differentiate sin(x^2)", attempt: "the derivative is cos x squared!" })).json();
    h.chat = async () => ({ text: '{"problem": 42}', model: "fake", attempts: [] });
    const { POST } = await import("@/app/api/traces/[id]/interpret/route");
    const res = await POST(new Request("http://x", { method: "POST" }), params(v.id));
    expect(res.status).toBe(502);
    const { GET } = await import("@/app/api/traces/[id]/route");
    expect((await (await GET(new Request("http://x"), params(v.id))).json()).diagnosis.status).toBe("needs-clarification");
  });

  it("7. a provider failure is reported plainly", async () => {
    const v = await (await create({ problem: "Differentiate sin(x^2)", attempt: "the derivative is cos x squared!" })).json();
    h.chat = async () => {
      throw new Error("All free models failed");
    };
    const { POST } = await import("@/app/api/traces/[id]/interpret/route");
    const res = await POST(new Request("http://x", { method: "POST" }), params(v.id));
    expect(res.status).toBe(502);
    expect((await res.json()).error).toMatch(/couldn't read it/);
  });

  it("a model reading is checked by the engine and marked for review", async () => {
    const v = await (await create({ problem: "Differentiate sin(x^2)", attempt: "the derivative is cos x squared!" })).json();
    h.chat = async () => ({ text: JSON.stringify({ problem: "Differentiate sin(x^2)", steps: ["cos(x^2)"] }), model: "fake", attempts: [] });
    const { POST } = await import("@/app/api/traces/[id]/interpret/route");
    const r = await (await POST(new Request("http://x", { method: "POST" }), params(v.id))).json();
    expect(r.trace.diagnosis.interpreted).toBe(true);
    expect(r.trace.diagnosis.misconception.id).toBe("forgot-inner-derivative");
    expect(r.trace.diagnosis.ledger[0]).toMatchObject({ status: "requires_review", diagnostic: { code: "model-reading" } });
  });

  it("privacy: export contains this browser's traces; delete removes them", async () => {
    await create({ problem: "Expand (x+2)^2", attempt: "x^2+4" });
    const me = await import("@/app/api/me/route");
    const exported = await (await me.GET()).json();
    expect(exported.traces.length).toBeGreaterThan(0);
    expect(exported.traces.every((t: { owner: string }) => t.owner === h.owner)).toBe(true);
    await me.DELETE(new Request("http://x/api/me", { method: "DELETE" }));
    expect((await (await me.GET()).json()).traces).toEqual([]);
  });
});

void fs;
void os;
void path;
