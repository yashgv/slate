import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { errorResponse, HttpError } from "@/lib/access";
import { track } from "@/lib/analytics";
import { Busy, newLesson } from "@/lib/lessons";
import { RenderOptions } from "@/lib/schema";
import * as traces from "@/lib/trace/store";
import { ownTrace } from "../../_access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/**
 * From one mistake to the whole idea: start an animated lesson (the existing
 * lesson pipeline) on the concept behind this trace, aimed at the mistake.
 */
export async function POST(_req: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const { t, owner } = await ownTrace(id);
    if (t.lessonId) return NextResponse.json({ id: t.lessonId });
    const d = t.diagnosis;
    if (!d.objective) throw new HttpError("There is no concept to build a lesson on yet.", 409);
    const plain = d.headline.replace(/\\[a-z]+/g, " ").replace(/[{}]/g, "").replace(/\s+/g, " ").trim();
    const prompt =
      d.objective.title + ", using the example " + plain + "." +
      (d.misconception ? " The learner's mistake was: " + d.misconception.title.toLowerCase() + ". Show exactly why that move fails and what the correct one does." : "");
    const options = RenderOptions.parse({ approach: d.misconception ? "geometric" : "intuition", level: "undergrad", space: "2d", seconds: 45 });
    let lesson;
    try {
      lesson = await newLesson(owner, prompt, options);
    } catch (e) {
      if (e instanceof Busy) throw new HttpError(e.message, 429);
      throw e;
    }
    await traces.update(id, (x) => {
      x.lessonId = lesson.id;
    });
    void track("lesson_from_trace", owner, { objective: d.objective.id }, (await cookies()).get("slate_analytics")?.value);
    return NextResponse.json({ id: lesson.id }, { status: 201 });
  } catch (e) {
    return errorResponse(e, "Could not start the lesson.");
  }
}
