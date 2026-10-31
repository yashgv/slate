import { NextResponse } from "next/server";
import { summary } from "@/lib/analytics";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Aggregate product metrics (no individual data). Available only when
 * METRICS_TOKEN is set and sent as `x-metrics-token`.
 */
export async function GET(req: Request) {
  const token = process.env.METRICS_TOKEN;
  if (!token || req.headers.get("x-metrics-token") !== token) return new NextResponse("Not found", { status: 404 });
  const days = Math.min(365, Math.max(1, Number(new URL(req.url).searchParams.get("days")) || 30));
  return NextResponse.json(await summary(days));
}
