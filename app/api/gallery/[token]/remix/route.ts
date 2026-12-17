import { NextResponse } from "next/server";
import { audit } from "@/lib/db";
import { errorResponse, HttpError, principal } from "@/lib/access";
import { recordRemix } from "@/lib/gallery";
import { remixLesson } from "@/lib/lessons";
import { hit } from "@/lib/ratelimit";
import { resolveShare, SHARE_TOKEN } from "@/lib/shares";
import * as store from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ token: string }> };

/**
 * Remix a lesson the caller can see through a live share link (public or
 * unlisted): a new lesson they own, with the storyboard and video copied,
 * opened in Studio to edit. No model call.
 */
export async function POST(_req: Request, ctx: Ctx) {
  try {
    const { token } = await ctx.params;
    const gone = new HttpError("This lesson can't be remixed: the link may have been turned off.", 404);
    if (!SHARE_TOKEN.test(token)) throw gone;
    const link = resolveShare(token, "lesson");
    if (!link) throw gone;
    const p = await principal();
    hit("write", p.ownerId);
    const source = await store.read(link.resourceId).catch(() => null);
    if (!source) throw gone;
    if (!source.plan) throw new HttpError("This lesson has no storyboard to remix yet.", 409);
    const lesson = await remixLesson(p.ownerId, source, link);
    recordRemix(lesson.id, source.id, link, p.ownerId);
    audit("lesson.remixed", { ownerId: p.ownerId, userId: p.user?.id }, { type: "lesson", id: lesson.id }, "from " + source.id);
    return NextResponse.json({ id: lesson.id, remixOf: lesson.remixOf }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
