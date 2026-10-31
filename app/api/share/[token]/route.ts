import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, HttpError } from "@/lib/access";
import { track } from "@/lib/analytics";
import { checkPractice } from "@/lib/trace/engine";
import * as traces from "@/lib/trace/store";
import { sharedView } from "@/lib/trace/view";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ token: string }> };

async function shared(token: string) {
  const t = await traces.byToken(token);
  if (!t) throw new HttpError("This link doesn't work any more: it may have been turned off by its owner.", 404);
  return t;
}

export async function GET(_req: Request, ctx: Ctx) {
  try {
    return NextResponse.json(sharedView(await shared((await ctx.params).token)));
  } catch (e) {
    return errorResponse(e);
  }
}

const Answer = z.object({ answer: z.string().trim().min(1).max(500) });

/**
 * Anyone with the link may try the challenge. Checked on the server (the
 * answer key is never sent); nothing about the visitor's answer is stored.
 */
export async function POST(req: Request, ctx: Ctx) {
  try {
    const t = await shared((await ctx.params).token);
    const p = t.diagnosis.practice;
    if (!p) throw new HttpError("This explanation has no challenge.", 404);
    const { answer } = Answer.parse(await req.json());
    const result = checkPractice(p, answer);
    void track("share_challenge_attempted", null, { correct: result.correct }, (await cookies()).get("slate_analytics")?.value);
    return NextResponse.json({ result: { ...result, answerLatex: result.correct ? p.answerLatex : null } });
  } catch (e) {
    return errorResponse(e);
  }
}
