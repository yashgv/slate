import { NextResponse } from "next/server";
import { errorResponse, ownerId, ownerIds } from "@/lib/access";
import { recommend, skillStates } from "@/lib/trace/skills";
import * as traces from "@/lib/trace/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Skills, what was demonstrated, what is worth revisiting, and why. From recorded work only. */
export async function GET() {
  try {
    const records = traces.recordsOf(await traces.listFor(await ownerIds(), 1000));
    return NextResponse.json({ skills: skillStates(records), recommendations: recommend(records), records: records.length });
  } catch (e) {
    return errorResponse(e);
  }
}
