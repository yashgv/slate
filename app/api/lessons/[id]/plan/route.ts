import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, HttpError, loadLesson } from "@/lib/access";
import { BUSY } from "@/lib/lesson";
import { Busy, redraft, startPlan } from "@/lib/pipeline";
import type { Attachment } from "@/lib/planner";
import * as store from "@/lib/store";
import { view } from "@/lib/view";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

type Ctx = { params: Promise<{ id: string }> };

const Body = z.object({
  /** Re-draft one scene (0-based) with optional direction; omit to re-draft the whole storyboard. */
  sceneIndex: z.number().int().min(0).max(20).optional(),
  note: z.string().max(500).default(""),
});

export async function POST(req: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const { lesson } = await loadLesson(id, "write");
    const body = Body.parse(await req.json().catch(() => ({})));
    if (BUSY.includes(lesson.status)) throw new HttpError("The lesson is busy. Wait for it, or cancel first.", 409);

    if (body.sceneIndex !== undefined) {
      if (!lesson.plan?.scenes[body.sceneIndex]) throw new HttpError("No such scene.", 404);
      try {
        const next = await redraft(id, body.sceneIndex, body.note);
        return NextResponse.json(view(next, true));
      } catch (e) {
        if (e instanceof Busy) throw new HttpError(e.message, 409);
        throw e;
      }
    }

    const attachments = (await store.readJson<Attachment[]>(id, "attachments.json")) ?? [];
    try {
      // Asked for a new storyboard: never hand back the cached one.
      startPlan(id, attachments, { fresh: true });
    } catch (e) {
      if (e instanceof Busy) throw new HttpError(e.message, 409);
      throw e;
    }
    return NextResponse.json(view(await store.read(id), true), { status: 202 });
  } catch (e) {
    return errorResponse(e, "Could not re-draft the storyboard.");
  }
}
