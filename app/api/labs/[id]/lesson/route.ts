import { NextResponse } from "next/server";
import { errorResponse, HttpError, principal } from "@/lib/access";
import { labById } from "@/lib/labs";
import { lessonFromLab } from "@/lib/lessons";
import { hit } from "@/lib/ratelimit";
import { RenderOptions } from "@/lib/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Turn a lab into a lesson: a storyboard built from the lab with no model
 * call, every scene drawn by a trusted template. Opens in Studio, ready to
 * edit and render.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const lab = labById((await ctx.params).id);
    if (!lab) throw new HttpError("Unknown lab.", 404);
    const p = await principal();
    hit("generate", p.ownerId);
    const body = await req.json().catch(() => ({}));
    const lesson = await lessonFromLab(p.ownerId, lab, RenderOptions.parse(body?.options ?? {}));
    return NextResponse.json({ id: lesson.id }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
