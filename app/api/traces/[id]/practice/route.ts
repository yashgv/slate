import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, HttpError } from "@/lib/access";
import { track } from "@/lib/analytics";
import { checkPractice, diagnose, hashSeed } from "@/lib/trace/engine";
import * as traces from "@/lib/trace/store";
import { ownerView } from "@/lib/trace/view";
import { recordAttempt } from "@/lib/library";
import { ownTrace } from "../../_access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const Answer = z.object({
  index: z.number().int().min(0),
  answer: z.string().trim().min(1, "Write your answer first.").max(500),
  hints: z.number().int().min(0).max(3).default(0),
});

/** Check an answer to a practice problem, and record it. The answer key never leaves the server. */
export async function POST(req: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const { t, owner } = await ownTrace(id);
    const body = Answer.parse(await req.json());
    const p = t.practice[body.index];
    if (!p) throw new HttpError("No such practice problem.", 404);
    const result = checkPractice(p.problem, body.answer);
    // Independent: first attempt, no hints, answer not revealed.
    recordAttempt(t.owner, {
      source: { type: "trace", id },
      itemId: id + ":" + body.index,
      domain: "mathematics",
      concept: p.problem.objective,
      kind: "step-by-step",
      correct: result.correct,
      independent: body.hints === 0 && !p.attempts.length && !(p as { revealed?: boolean }).revealed,
      hints: body.hints,
    });
    const next = await traces.update(id, (x) => {
      x.practice[body.index].attempts.push({ answer: body.answer, correct: result.correct, misconception: result.misconception, hints: body.hints, at: new Date().toISOString() });
    });
    void track("practice_attempted", owner, { objective: p.problem.objective, correct: result.correct, hints: body.hints, misconception: result.misconception?.id }, (await cookies()).get("slate_analytics")?.value);
    return NextResponse.json({ result, trace: ownerView(next) });
  } catch (e) {
    return errorResponse(e);
  }
}

const Action = z.object({ action: z.enum(["another", "reveal"]), index: z.number().int().min(0).optional() });

/** Another problem on the same idea, or reveal the answer to one (after trying it). */
export async function PUT(req: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const { t } = await ownTrace(id);
    const body = Action.parse(await req.json());
    if (body.action === "reveal") {
      const p = t.practice[body.index ?? -1];
      if (!p) throw new HttpError("No such practice problem.", 404);
      if (!p.attempts.length) throw new HttpError("Try it once before seeing the answer.", 409);
      const next = await traces.update(id, (x) => {
        (x.practice[body.index!] as typeof p & { revealed?: boolean }).revealed = true;
      });
      return NextResponse.json({ trace: ownerView(next) });
    }
    if (t.practice.length >= 12) throw new HttpError("That's plenty for one trace: start a new one.", 409);
    // Same objective, new numbers: re-run the engine with a new seed and take its practice problem.
    const seen = new Set(t.practice.map((p) => p.problem.problem));
    let fresh = null;
    for (let k = 1; k < 12 && !fresh; k++) {
      const d = diagnose(t.input, { seed: hashSeed(t.id + ":" + (t.practice.length + k)) });
      if (d.practice && !seen.has(d.practice.problem)) fresh = d.practice;
    }
    if (!fresh) throw new HttpError("No new practice problem for this one.", 409);
    const next = await traces.update(id, (x) => {
      x.practice.push({ problem: fresh!, attempts: [] });
    });
    return NextResponse.json({ trace: ownerView(next) });
  } catch (e) {
    return errorResponse(e);
  }
}
