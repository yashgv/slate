import { NextResponse } from "next/server";
import { errorResponse, HttpError, ownerId } from "@/lib/access";
import { answer, byCode, byIdForStudent, join, studentView } from "@/lib/class/store";
import { clientKey, hit } from "@/lib/ratelimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ code: string }> };

/** By the code on the board, or by the warm-up's id for a student already in it (codes end with the warm-up). */
async function find(ctx: Ctx, owner: string) {
  const { code } = await ctx.params;
  const w = code.startsWith("w_") ? byIdForStudent(code, owner) : byCode(code);
  if (w) return w;
  hit("join-miss", await clientKey());
  throw new HttpError("No warm-up is running with that code. Check it against the board.", 404);
}

export async function GET(_req: Request, ctx: Ctx) {
  try {
    const owner = await ownerId();
    return NextResponse.json(studentView(await find(ctx, owner), owner));
  } catch (e) {
    return errorResponse(e);
  }
}

/** { nickname } joins; { round, attempt } answers. */
export async function POST(req: Request, ctx: Ctx) {
  try {
    const owner = await ownerId();
    hit("answer", owner);
    const w = await find(ctx, owner);
    const body = await req.json();
    if (typeof body?.nickname === "string") join(w, owner, body);
    else answer(w, owner, body);
    return NextResponse.json(studentView(w, owner));
  } catch (e) {
    return errorResponse(e);
  }
}
