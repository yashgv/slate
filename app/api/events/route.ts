import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ownerId } from "@/lib/access";
import { EVENTS, track, type EventName } from "@/lib/analytics";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({ event: z.string().max(40), props: z.record(z.unknown()).default({}) });

/** Browser-side product events. Unknown events and properties are dropped (lib/analytics.ts). */
export async function POST(req: Request) {
  try {
    const { event, props } = Body.parse(await req.json());
    if (event in EVENTS) {
      const owner = await ownerId().catch(() => null);
      await track(event as EventName, owner, props, (await cookies()).get("slate_analytics")?.value);
    }
  } catch {
    /* analytics never fails a page */
  }
  return new NextResponse(null, { status: 204 });
}
