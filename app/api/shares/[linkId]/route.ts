import { NextResponse } from "next/server";
import { errorResponse, HttpError, principal } from "@/lib/access";
import { revokeShare } from "@/lib/shares";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Revoke one share link. The link stops working at once; other links are unaffected. */
export async function DELETE(_req: Request, ctx: { params: Promise<{ linkId: string }> }) {
  try {
    const { linkId } = await ctx.params;
    const p = await principal();
    if (!/^sh_[A-Za-z0-9_-]{12}$/.test(linkId) || !revokeShare(linkId, p.ownerIds, p.user?.id)) throw new HttpError("Link not found.", 404);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
