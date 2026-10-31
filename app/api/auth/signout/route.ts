import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/access";
import { SESSION_COOKIE, signOut } from "@/lib/auth";
import { clearSession, rotateOwner } from "@/lib/session-cookie";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Sign out, and give this browser a new empty identity (shared computers). */
export async function POST(req: Request) {
  try {
    signOut((await cookies()).get(SESSION_COOKIE)?.value);
    const res = NextResponse.json({ ok: true });
    clearSession(res);
    rotateOwner(res, req);
    return res;
  } catch (e) {
    return errorResponse(e);
  }
}
