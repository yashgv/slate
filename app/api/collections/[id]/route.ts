import { NextResponse } from "next/server";
import { errorResponse, HttpError, principal } from "@/lib/access";
import { deleteCollection, getCollection, updateCollection } from "@/lib/library";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  try {
    const c = getCollection((await ctx.params).id, (await principal()).ownerIds);
    if (!c) throw new HttpError("Collection not found.", 404);
    return NextResponse.json({ collection: c });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function PATCH(req: Request, ctx: Ctx) {
  try {
    const c = updateCollection((await ctx.params).id, (await principal()).ownerIds, await req.json());
    if (!c) throw new HttpError("Collection not found.", 404);
    return NextResponse.json({ collection: c });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  try {
    if (!deleteCollection((await ctx.params).id, (await principal()).ownerIds)) throw new HttpError("Collection not found.", 404);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
