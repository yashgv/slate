import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { errorResponse, principal } from "@/lib/access";
import { track } from "@/lib/analytics";
import { createWarmup } from "@/lib/class/store";
import { hit } from "@/lib/ratelimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Start a warm-up. No model call: the problem is checked by Slate's own engine first. */
export async function POST(req: Request) {
  try {
    const p = await principal();
    hit("write", p.ownerId);
    const body = await req.json();
    const w = createWarmup(p.ownerIds, body);
    void track("warmup_started", p.ownerId, { skill: w.skill, source: body.source === "suggested" ? "suggested" : "own" }, (await cookies()).get("slate_analytics")?.value);
    return NextResponse.json({ id: w.id }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
