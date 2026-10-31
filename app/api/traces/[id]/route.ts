import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/lib/access";
import { track } from "@/lib/analytics";
import * as traces from "@/lib/trace/store";
import { ownerView } from "@/lib/trace/view";
import { ownTrace } from "../_access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  try {
    const { t } = await ownTrace((await ctx.params).id);
    return NextResponse.json(ownerView(t));
  } catch (e) {
    return errorResponse(e);
  }
}

const Patch = z.object({
  /** Sharing: private revokes the link; rotate mints a new one (the old link stops working). */
  share: z.object({ mode: z.enum(["private", "unlisted", "public"]), includeAttempt: z.boolean().optional(), rotate: z.boolean().optional() }).optional(),
  feedback: z.object({
    helped: z.enum(["yes", "partly", "no"]),
    diagnosisRight: z.enum(["yes", "no", "unsure"]).nullable().default(null),
    unclear: z.string().max(500).default(""),
  }).optional(),
});

export async function PATCH(req: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const { owner } = await ownTrace(id);
    const body = Patch.parse(await req.json());
    const opt = (await cookies()).get("slate_analytics")?.value;
    let t = await traces.read(id);
    if (body.share) {
      t = await traces.setShare(id, body.share.mode, { includeAttempt: body.share.includeAttempt, rotate: body.share.rotate });
      void track("trace_shared", owner, { mode: body.share.mode }, opt);
    }
    if (body.feedback) {
      t = await traces.update(id, (x) => {
        x.feedback = { ...body.feedback!, at: new Date().toISOString() };
      });
      void track("feedback_given", owner, { helped: body.feedback.helped, diagnosisRight: body.feedback.diagnosisRight ?? undefined }, opt);
    }
    return NextResponse.json(ownerView(t));
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    await ownTrace(id);
    await traces.remove(id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
