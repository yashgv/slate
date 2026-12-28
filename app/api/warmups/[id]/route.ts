import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, principal } from "@/lib/access";
import { track } from "@/lib/analytics";
import { answered, correctIn, PHASES } from "@/lib/class/model";
import { advance, boardOf, deleteWarmup, getWarmup, reportOf } from "@/lib/class/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** The board (counts and maths, safe to project), or with ?report=1 the teacher's own view with nicknames. */
export async function GET(req: Request, ctx: Ctx) {
  try {
    const { ownerIds } = await principal();
    const w = getWarmup((await ctx.params).id, ownerIds);
    return NextResponse.json(new URL(req.url).searchParams.has("report") ? reportOf(w, ownerIds) : boardOf(w, ownerIds));
  } catch (e) {
    return errorResponse(e);
  }
}

const Move = z.object({ from: z.enum(PHASES), to: z.enum(["next", "finish"]).default("next") });

export async function PATCH(req: Request, ctx: Ctx) {
  try {
    const p = await principal();
    const { from, to } = Move.parse(await req.json());
    const id = (await ctx.params).id;
    const before = getWarmup(id, p.ownerIds).phase;
    const w = advance(id, p.ownerIds, from, to);
    const board = boardOf(w, p.ownerIds);
    const opt = (await cookies()).get("slate_analytics")?.value;
    if (before === "answer" && w.phase === "reveal") void track("warmup_revealed", p.ownerId, { students: answered(board.first ?? []) }, opt);
    // An empty run is a teacher trying it out, not a lesson.
    if (before !== "done" && w.phase === "done" && answered(board.first ?? [])) {
      void track("warmup_finished", p.ownerId, { students: board.joined, correctBefore: correctIn(board.first ?? []), correctAfter: correctIn(board.second ?? []) }, opt);
    }
    return NextResponse.json(board);
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  try {
    deleteWarmup((await ctx.params).id, (await principal()).ownerIds);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
