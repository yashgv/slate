import { NextResponse } from "next/server";
import { errorResponse, HttpError, loadLesson } from "@/lib/access";
import { Busy, cancel, startRender } from "@/lib/pipeline";
import * as store from "@/lib/store";
import { view } from "@/lib/view";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/**
 * Start rendering the lesson's storyboard. Returns at once; progress is on the
 * lesson. `fresh` asks for new code for every model-written scene (a new take)
 * instead of reusing what still matches the storyboard.
 */
export async function POST(req: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const { lesson } = await loadLesson(id, "write");
    if (!lesson.plan) throw new HttpError("There is no storyboard to render yet.", 409);
    const body = await req.json().catch(() => ({}));
    try {
      startRender(id, { fresh: body?.fresh === true });
    } catch (e) {
      if (e instanceof Busy) throw new HttpError(e.message, 409);
      throw e;
    }
    return NextResponse.json(view(await store.read(id), true), { status: 202 });
  } catch (e) {
    return errorResponse(e);
  }
}

/** Cancel whatever the lesson is doing (planning, rendering, an alternative clip). */
export async function DELETE(_req: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    await loadLesson(id, "write");
    return NextResponse.json({ cancelled: cancel(id) });
  } catch (e) {
    return errorResponse(e);
  }
}
