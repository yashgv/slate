import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, HttpError, ownerId, ownerIds } from "@/lib/access";
import { AttachmentInput } from "@/lib/lesson";
import { Busy, newLesson } from "@/lib/lessons";
import { RenderOptions } from "@/lib/schema";
import * as store from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** ~3.5 MB files arrive base64-encoded as data: URLs. */
const MAX_ATTACHMENT_CHARS = 4_800_000;

const Body = z.object({
  prompt: z.string().max(4000, "Keep the prompt under 4,000 characters.").default(""),
  attachments: z
    .array(AttachmentInput.extend({ data: z.string().max(MAX_ATTACHMENT_CHARS, "An attachment is larger than 3.5 MB.") }))
    .max(8)
    .default([]),
  options: RenderOptions,
});

/** The learner's lessons, newest first (`?limit=`, default 50, at most 500). */
export async function GET(req: Request) {
  try {
    const limit = Math.min(500, Math.max(1, Number(new URL(req.url).searchParams.get("limit")) || 50));
    return NextResponse.json({ lessons: await store.list(await ownerIds(), limit) });
  } catch (e) {
    return errorResponse(e);
  }
}

/** Create a lesson and start planning it. Returns at once; the page polls the lesson. */
export async function POST(req: Request) {
  try {
    const owner = await ownerId();
    const body = Body.parse(await req.json());
    if (!body.prompt.trim() && !body.attachments.length) throw new HttpError("Describe a concept or attach a problem.", 400);
    try {
      const lesson = await newLesson(owner, body.prompt, body.options, body.attachments);
      return NextResponse.json({ id: lesson.id }, { status: 201 });
    } catch (e) {
      if (e instanceof Busy) throw new HttpError(e.message, 429);
      throw e;
    }
  } catch (e) {
    return errorResponse(e, "Could not create the lesson.");
  }
}
