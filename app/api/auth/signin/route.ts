import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, ownerId } from "@/lib/access";
import { pruneSessions, signIn } from "@/lib/auth";
import { clientKey, hit } from "@/lib/ratelimit";
import { setSession } from "@/lib/session-cookie";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({ email: z.string().max(254), password: z.string().max(200) });

/** Sign in. This browser's work joins the account's. */
export async function POST(req: Request) {
  try {
    hit("auth", await clientKey());
    const { user, token, expires } = await signIn(Body.parse(await req.json()), await ownerId());
    pruneSessions();
    const res = NextResponse.json({ user });
    setSession(res, req, token, expires);
    return res;
  } catch (e) {
    return errorResponse(e);
  }
}
