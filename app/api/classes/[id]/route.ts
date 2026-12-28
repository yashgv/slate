import { NextResponse } from "next/server";
import { errorResponse, principal } from "@/lib/access";
import { classHome, deleteClass, getClass, purge, updateClass } from "@/lib/class/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** The class's home: what to run next and why, what keeps coming back, and past warm-ups. ?swap=n for another problem. */
export async function GET(req: Request, ctx: Ctx) {
  try {
    const cls = getClass((await ctx.params).id, (await principal()).ownerIds);
    purge();
    const swap = Math.min(500, Math.max(0, Math.floor(Number(new URL(req.url).searchParams.get("swap")) || 0)));
    return NextResponse.json(classHome(cls, swap));
  } catch (e) {
    return errorResponse(e);
  }
}

export async function PATCH(req: Request, ctx: Ctx) {
  try {
    return NextResponse.json({ class: updateClass((await ctx.params).id, (await principal()).ownerIds, await req.json()) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  try {
    deleteClass((await ctx.params).id, (await principal()).ownerIds);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
