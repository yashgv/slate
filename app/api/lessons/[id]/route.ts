import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, HttpError, loadLesson, noteShareView, principal } from "@/lib/access";
import { recordView } from "@/lib/library";
import { BUSY } from "@/lib/lesson";
import { checkPlan } from "@/lib/math/checks";
import { cancel, isActive, reconcile } from "@/lib/pipeline";
import { LenientPlan } from "@/lib/schema";
import { hasActiveShare, revokeAll } from "@/lib/shares";
import * as store from "@/lib/store";
import { view } from "@/lib/view";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const { lesson, isOwner, share } = await loadLesson(id, "read");
    // The page polls while a lesson renders: only the first look counts as a view.
    if (new URL(_req.url).searchParams.has("first")) {
      noteShareView(share);
      const p = await principal();
      recordView(p.ownerId, { type: "lesson", id }, lesson.plan?.title ?? lesson.prompt.slice(0, 80), share?.id ?? null);
    }
    const v = view(await reconcile(lesson), isOwner);
    return NextResponse.json({ ...v, shared: isOwner ? hasActiveShare({ type: "lesson", id }) : true });
  } catch (e) {
    return errorResponse(e);
  }
}

const Patch = z.object({
  plan: LenientPlan.optional(),
});

/** Edit the storyboard (re-checked on save). Sharing has its own route (./shares). */
export async function PATCH(req: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const { lesson } = await loadLesson(id, "write");
    const body = Patch.parse(await req.json());
    if (body.plan && (BUSY.includes(lesson.status) || isActive(id))) {
      throw new HttpError("The storyboard cannot change while the lesson is being generated.", 409);
    }
    const checked = body.plan ? checkPlan(body.plan) : null;
    const next = await store.update(id, (l) => {
      if (checked) {
        l.plan = checked.plan;
        // Plan edits invalidate the plan checks; render checks stay with the video.
        l.checks = [...checked.checks, ...l.checks.filter((c) => c.kind === "render")];
        if (l.status === "failed" || l.status === "draft") l.status = "planned";
        l.stale = Boolean(l.video);
      }
      return l;
    });
    return NextResponse.json(view(next, true));
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    await loadLesson(id, "write");
    cancel(id);
    revokeAll({ type: "lesson", id });
    await store.remove(id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
