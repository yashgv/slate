import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { errorResponse, HttpError } from "@/lib/access";
import { track } from "@/lib/analytics";
import { interpret } from "@/lib/trace/interpret";
import * as traces from "@/lib/trace/store";
import { ownerView } from "@/lib/trace/view";
import { ownTrace } from "../../_access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Ask a model to read working the parser could not, then check it with the
 * deterministic engine. Only on the learner's request: it spends a model call.
 */
export async function POST(_req: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const { t, owner } = await ownTrace(id);
    const opt = (await cookies()).get("slate_analytics")?.value;
    let result;
    try {
      result = await interpret(t.input);
    } catch (e: any) {
      void track("interpret_requested", owner, { ok: false }, opt);
      throw new HttpError("Slate couldn't read it with the help of a model either (" + String(e?.message ?? e).slice(0, 160) + "). Try writing each step as one expression per line.", 502);
    }
    void track("interpret_requested", owner, { ok: true }, opt);
    const next = await traces.update(id, (x) => {
      x.diagnosis = result.diagnosis;
      x.practice = result.diagnosis.practice ? [{ problem: result.diagnosis.practice, attempts: [] }] : [];
    });
    return NextResponse.json({ trace: ownerView(next), reading: result.reading });
  } catch (e) {
    return errorResponse(e);
  }
}

type Ctx = { params: Promise<{ id: string }> };
