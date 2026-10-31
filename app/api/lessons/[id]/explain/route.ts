import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, HttpError, loadLesson } from "@/lib/access";
import type { ExplainMode } from "@/lib/lesson";
import { log } from "@/lib/log";
import * as store from "@/lib/store";
import { explain } from "@/lib/tutor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180;

type Ctx = { params: Promise<{ id: string }> };

const MODES = ["intuitive", "visual", "steps", "example"] as const satisfies readonly ExplainMode[];
const MAX_BRANCHES = 60;

const Body = z.object({
  sceneId: z.number().int().positive(),
  /** Seconds into the scene where the learner paused, if known. */
  at: z.number().min(0).max(3600).nullable().default(null),
  mode: z.enum(MODES),
  question: z.string().max(600).default(""),
});

/** One explanation per lesson at a time: each is a model call against a shared daily quota. */
const g = globalThis as unknown as { __slateExplaining?: Set<string> };
const explaining = (g.__slateExplaining ??= new Set());

/**
 * "I'm lost here": an alternative explanation of one scene, grounded in that
 * scene and the moment the learner paused. Stored as a branch of the scene;
 * the original is never touched.
 */
export async function POST(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  let claimed = false;
  try {
    const { lesson } = await loadLesson(id, "write");
    const body = Body.parse(await req.json());
    if (!lesson.plan?.scenes.some((s) => s.id === body.sceneId)) throw new HttpError("No such scene.", 404);
    if (lesson.branches.length >= MAX_BRANCHES) throw new HttpError("This lesson has reached its limit of saved explanations. Delete a few first.", 409);
    if (explaining.has(id)) throw new HttpError("Already working on an explanation for this lesson.", 429);
    explaining.add(id);
    claimed = true;

    const branch = await explain({ lesson, ...body, signal: req.signal });
    await store.update(id, (l) => {
      l.branches = [...l.branches, branch];
      return l;
    });
    log.info("lesson.explained", { lesson: id, scene: body.sceneId, mode: body.mode, model: branch.model });
    return NextResponse.json({ branch }, { status: 201 });
  } catch (e) {
    return errorResponse(e, "Could not write an explanation. Try again in a moment.");
  } finally {
    if (claimed) explaining.delete(id);
  }
}
