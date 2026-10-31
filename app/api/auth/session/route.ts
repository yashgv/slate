import { NextResponse } from "next/server";
import { errorResponse, principal } from "@/lib/access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Who is signed in on this browser, if anyone. */
export async function GET() {
  try {
    const p = await principal();
    return NextResponse.json({ user: p.user, browsers: p.ownerIds.length });
  } catch (e) {
    return errorResponse(e);
  }
}
