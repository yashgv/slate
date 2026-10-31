import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, requireUser } from "@/lib/access";
import { changePassword } from "@/lib/auth";
import { clientKey, hit } from "@/lib/ratelimit";
import { setSession } from "@/lib/session-cookie";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({ current: z.string().max(200), next: z.string().max(200) });

/** Change the password. Every other session is signed out; this one gets a fresh token. */
export async function POST(req: Request) {
  try {
    hit("auth", await clientKey());
    const p = await requireUser();
    const body = Body.parse(await req.json());
    const { token, expires } = await changePassword(p.user.id, body.current, body.next);
    const res = NextResponse.json({ ok: true });
    setSession(res, req, token, expires);
    return res;
  } catch (e) {
    return errorResponse(e);
  }
}
