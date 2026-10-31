import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { errorResponse, ownerId, ownerIds } from "@/lib/access";
import { track } from "@/lib/analytics";
import { diagnose } from "@/lib/trace/engine";
import { TraceInput } from "@/lib/trace/schema";
import * as traces from "@/lib/trace/store";
import { ownerView } from "@/lib/trace/view";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The learner's traces, newest first, as light summaries. */
export async function GET() {
  try {
    const list = await traces.listFor(await ownerIds());
    return NextResponse.json({
      traces: list.map((t) => ({
        id: t.id, createdAt: t.createdAt, updatedAt: t.updatedAt, headline: t.diagnosis.headline, status: t.diagnosis.status,
        objective: t.diagnosis.objective, misconception: t.diagnosis.misconception?.title ?? null,
        practised: t.practice.some((p) => p.attempts.length), solved: t.practice.some((p) => p.attempts.some((a) => a.correct)),
        shared: t.share.mode !== "private",
      })),
    });
  } catch (e) {
    return errorResponse(e);
  }
}

/**
 * Diagnose a problem and its working, and save it. Deterministic and fast:
 * no model call, no render. Returns the stored trace.
 */
export async function POST(req: Request) {
  try {
    const owner = await ownerId();
    const input = TraceInput.parse(await req.json());
    const opt = (await cookies()).get("slate_analytics")?.value;
    void track("trace_submitted", owner, { hasWorking: Boolean(input.attempt.trim()), lines: input.attempt.split("\n").filter(Boolean).length }, opt);
    const diagnosis = diagnose(input);
    const t = await traces.create(owner, input, diagnosis);
    void track("diagnosis_delivered", owner, {
      status: diagnosis.status, objective: diagnosis.objective?.id, category: diagnosis.category, ms: diagnosis.ms,
      verified: diagnosis.checks.verified, unverified: diagnosis.checks.unverified, misconception: diagnosis.misconception?.id,
    }, opt);
    return NextResponse.json(ownerView(t), { status: 201 });
  } catch (e) {
    return errorResponse(e, "Could not check that.");
  }
}
