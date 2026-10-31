import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, HttpError, principal } from "@/lib/access";
import { labById } from "@/lib/labs";
import { recordAttempt } from "@/lib/library";
import { predictionFor, publicQuestion } from "@/lib/predict";
import { hit } from "@/lib/ratelimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** A prediction question for this lab (?seed=n); the answer key stays on the server. */
export async function GET(req: Request, ctx: Ctx) {
  try {
    const lab = labById((await ctx.params).id);
    if (!lab) throw new HttpError("Unknown lab.", 404);
    const seed = Number(new URL(req.url).searchParams.get("seed")) || Math.floor(Math.random() * 1e9);
    const q = predictionFor(lab, seed);
    if (!q) throw new HttpError("This lab has no prediction questions yet.", 404);
    return NextResponse.json({ question: publicQuestion(q) });
  } catch (e) {
    return errorResponse(e);
  }
}

const Answer = z.object({ seed: z.number().int().nonnegative(), choice: z.number().int().min(0).max(3), firstTry: z.boolean().default(true) });

/**
 * Check a prediction. The question is regenerated from its seed and checked
 * here; the attempt goes into the practice ledger. It counts as independent
 * only on the first try, before the lab was played at that setting.
 */
export async function POST(req: Request, ctx: Ctx) {
  try {
    const lab = labById((await ctx.params).id);
    if (!lab) throw new HttpError("Unknown lab.", 404);
    const p = await principal();
    hit("write", p.ownerId);
    const { seed, choice, firstTry } = Answer.parse(await req.json());
    const q = predictionFor(lab, seed);
    if (!q) throw new HttpError("Question not found.", 404);
    const correct = choice === q.answer;
    recordAttempt(p.ownerId, {
      source: { type: "lab", id: lab.id },
      itemId: lab.id + ":" + seed,
      domain: lab.domain,
      concept: lab.concept,
      kind: "predict",
      correct,
      independent: firstTry,
    });
    return NextResponse.json({ correct, answer: q.answer, explanation: q.explanation, setting: q.setting });
  } catch (e) {
    return errorResponse(e);
  }
}
