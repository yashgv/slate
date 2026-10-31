import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, HttpError, principal } from "@/lib/access";
import { LAB_IDS } from "@/lib/labs";
import { LESSON_ID } from "@/lib/lesson";
import { addToCollection, removeFromCollection, reorderCollection } from "@/lib/library";
import * as store from "@/lib/store";
import * as traces from "@/lib/trace/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const Item = z.object({ type: z.enum(["lesson", "trace", "lab"]), id: z.string().min(1).max(64) });

/** Only things the caller owns (or the built-in labs) may go into their collection. */
async function assertOwnable(item: z.infer<typeof Item>, owners: string[]) {
  if (item.type === "lab") {
    if (!LAB_IDS.includes(item.id)) throw new HttpError("Unknown lab.", 404);
    return;
  }
  if (item.type === "lesson") {
    const l = LESSON_ID.test(item.id) ? await store.read(item.id).catch(() => null) : null;
    if (!l || !owners.includes(l.owner)) throw new HttpError("Lesson not found.", 404);
    return;
  }
  const t = await traces.read(item.id).catch(() => null);
  if (!t || !owners.includes(t.owner)) throw new HttpError("Trace not found.", 404);
}

export async function POST(req: Request, ctx: Ctx) {
  try {
    const p = await principal();
    const item = Item.parse(await req.json());
    await assertOwnable(item, p.ownerIds);
    const c = addToCollection((await ctx.params).id, p.ownerIds, item);
    if (!c) throw new HttpError("Collection not found.", 404);
    return NextResponse.json({ collection: c });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(req: Request, ctx: Ctx) {
  try {
    const p = await principal();
    const c = removeFromCollection((await ctx.params).id, p.ownerIds, Item.parse(await req.json()));
    if (!c) throw new HttpError("Collection not found.", 404);
    return NextResponse.json({ collection: c });
  } catch (e) {
    return errorResponse(e);
  }
}

/** Reorder: every item, in the new order. */
export async function PUT(req: Request, ctx: Ctx) {
  try {
    const p = await principal();
    const { order } = z.object({ order: z.array(Item).max(500) }).parse(await req.json());
    const c = reorderCollection((await ctx.params).id, p.ownerIds, order);
    if (!c) throw new HttpError("Collection not found.", 404);
    return NextResponse.json({ collection: c });
  } catch (e) {
    return errorResponse(e);
  }
}
