import { NextResponse } from "next/server";
import { errorResponse, principal } from "@/lib/access";
import { attemptsOf } from "@/lib/library";
import { conceptProgress } from "@/lib/progress";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The practice ledger: recent attempts and per-concept progress, for every identity the caller owns. */
export async function GET() {
  try {
    const attempts = attemptsOf((await principal()).ownerIds, 2000);
    return NextResponse.json({ concepts: conceptProgress(attempts), recent: attempts.slice(0, 30) });
  } catch (e) {
    return errorResponse(e);
  }
}
