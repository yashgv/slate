import { NextResponse } from "next/server";
import { activeProvider, hasGeminiKey, hasOpenRouterKey } from "@/lib/models";
import { configuredCompatProviders } from "@/lib/openai-compat";
import { assertRendererCurrent } from "@/lib/renderer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Liveness for the container healthcheck (no dependencies), and with ?deep=1
 * a readiness report: renderer reachable and current, which providers are
 * configured (never the keys themselves).
 */
export async function GET(req: Request) {
  if (!new URL(req.url).searchParams.has("deep")) return NextResponse.json({ ok: true });
  let renderer: { ok: boolean; error?: string } = { ok: true };
  try {
    await assertRendererCurrent();
  } catch (e: any) {
    renderer = { ok: false, error: String(e?.message ?? e).slice(0, 300) };
  }
  return NextResponse.json(
    {
      ok: renderer.ok,
      renderer,
      provider: activeProvider(),
      openrouter: hasOpenRouterKey(),
      gemini: hasGeminiKey(),
      extra: configuredCompatProviders(),
    },
    { status: renderer.ok ? 200 : 503 },
  );
}
