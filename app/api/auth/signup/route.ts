import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, ownerId } from "@/lib/access";
import { signUp } from "@/lib/auth";
import { clientKey, hit } from "@/lib/ratelimit";
import { setSession } from "@/lib/session-cookie";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({ email: z.string().max(254), password: z.string().max(200), name: z.string().max(80).optional() });

/** Create an account. Everything this browser already made becomes the account's. */
export async function POST(req: Request) {
  try {
    hit("auth", await clientKey());
    const owner = await ownerId();
    const { user, token, expires } = await signUp(Body.parse(await req.json()), owner);
    const res = NextResponse.json({ user }, { status: 201 });
    setSession(res, req, token, expires);
    return res;
  } catch (e) {
    return errorResponse(e);
  }
}
