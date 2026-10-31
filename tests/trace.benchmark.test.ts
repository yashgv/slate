/**
 * The labelled Trace benchmark (bench/trace-cases.json): measures, rather
 * than asserts, how often the diagnosis is right, and fails only on the
 * failure that matters most: calling wrong working correct.
 *
 *   npx vitest run tests/trace.benchmark.test.ts
 */
import { describe, expect, it } from "vitest";
import data from "../bench/trace-cases.json";
import heldout from "../bench/trace-heldout.json";
import { diagnose } from "@/lib/trace/engine";

type Case = { id: string; problem: string; attempt: string; status: string; firstError?: number; misconception?: string | null };

for (const [name, set] of [["tuned", data], ["held-out", heldout]] as const) describe("Trace benchmark (" + name + ")", () => {
  const cases = set.cases as Case[];
  const rows = cases.map((c) => {
    const t0 = performance.now();
    const d = diagnose({ problem: c.problem, attempt: c.attempt, confusing: "", note: "" });
    return { c, d, ms: performance.now() - t0 };
  });

  it("never calls wrong working correct", () => {
    const falseCorrect = rows.filter((r) => r.c.status !== "correct" && r.d.status === "correct").map((r) => r.c.id);
    expect(falseCorrect).toEqual([]);
  });

  it("reports its accuracy", () => {
    const statusOk = rows.filter((r) => r.d.status === r.c.status);
    const errors = rows.filter((r) => r.c.status === "error");
    const located = errors.filter((r) => r.d.firstError === r.c.firstError);
    const shouldName = errors.filter((r) => r.c.misconception);
    const named = shouldName.filter((r) => r.d.misconception?.id === r.c.misconception);
    const namedAny = rows.filter((r) => r.d.misconception);
    const wrongName = namedAny.filter((r) => r.d.misconception!.id !== r.c.misconception);
    const falseAlarm = rows.filter((r) => r.c.status === "correct" && r.d.status !== "correct");
    const ms = rows.map((r) => r.ms).sort((a, b) => a - b);
    const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 + "%" : "n/a");

    const misses = rows.filter((r) => r.d.status !== r.c.status || (r.c.status === "error" && (r.d.firstError !== r.c.firstError || (r.d.misconception?.id ?? null) !== (r.c.misconception ?? null))));
    console.log(
      [
        "Trace benchmark (" + name + "): " + cases.length + " labelled cases",
        "  status correct:              " + statusOk.length + "/" + cases.length + " (" + pct(statusOk.length, cases.length) + ")",
        "  first wrong step located:    " + located.length + "/" + errors.length + " (" + pct(located.length, errors.length) + ")",
        "  misconception named (recall):" + " " + named.length + "/" + shouldName.length + " (" + pct(named.length, shouldName.length) + ")",
        "  misconception wrongly named: " + wrongName.length + "/" + namedAny.length + " named",
        "  false 'correct' on wrong:    " + rows.filter((r) => r.c.status !== "correct" && r.d.status === "correct").length,
        "  false alarm on correct:      " + falseAlarm.length + "/" + rows.filter((r) => r.c.status === "correct").length,
        "  time per diagnosis:          median " + ms[Math.floor(ms.length / 2)].toFixed(1) + " ms, p95 " + ms[Math.floor(ms.length * 0.95)].toFixed(1) + " ms, max " + ms[ms.length - 1].toFixed(1) + " ms",
        ...misses.map((r) => "  MISS " + r.c.id + ": expected " + r.c.status + (r.c.firstError !== undefined ? "@" + r.c.firstError : "") + " " + (r.c.misconception ?? "") + ", got " + r.d.status + (r.d.firstError !== null ? "@" + r.d.firstError : "") + " " + (r.d.misconception?.id ?? "")),
      ].join("\n"),
    );
    // A misconception named wrongly is worse than none: it is the one diagnosis error we refuse.
    expect(wrongName.map((r) => r.c.id)).toEqual([]);
  });
});
