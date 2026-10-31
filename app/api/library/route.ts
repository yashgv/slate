import { NextResponse } from "next/server";
import { errorResponse, principal } from "@/lib/access";
import { recentViews, sharedWithMe } from "@/lib/library";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Recently viewed and shared-with-me, for the caller. A revoked or expired link drops out of "shared". */
export async function GET() {
  try {
    const p = await principal();
    return NextResponse.json({ recent: recentViews(p.ownerIds, 12), shared: sharedWithMe(p.ownerIds) });
  } catch (e) {
    return errorResponse(e);
  }
}
