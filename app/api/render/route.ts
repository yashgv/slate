import { NextResponse } from "next/server";
import { z } from "zod";
import { RenderOptions } from "@/lib/schema";

export const runtime = "nodejs";
export const maxDuration = 60;

const Body = z.object({
  code: z.string().min(20),
  options: RenderOptions,
  title: z.string().default("visualization"),
  /** Skip scenes that crash instead of failing the job (the last-chance attempt). */
  lenient: z.boolean().default(false),
});

function service() {
  const url = process.env.RENDERER_URL;
  if (!url) throw new Error("RENDERER_URL is not set. Start the /renderer service and point to it.");
  return url.replace(/\/+$/, "");
}

function authHeaders(): Record<string, string> {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  if (process.env.RENDERER_TOKEN) h["x-api-key"] = process.env.RENDERER_TOKEN;
  return h;
}

/** Kick off a render. Returns a job id immediately; the client polls GET. */
export async function POST(req: Request) {
  let body: z.infer<typeof Body>;
  try {
    body = Body.parse(await req.json());
  } catch (e: any) {
    return NextResponse.json({ error: "Bad request: " + e.message }, { status: 400 });
  }

  try {
    const res = await fetch(service() + "/render", {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify(body),
    });
    const text = await res.text();
    if (!res.ok) {
      return NextResponse.json(
        { error: "Renderer rejected the job: " + text.slice(0, 500) },
        { status: res.status },
      );
    }
    return NextResponse.json(JSON.parse(text));
  } catch (e: any) {
    return NextResponse.json(
      { error: "Cannot reach the renderer: " + (e?.message ?? e) },
      { status: 502 },
    );
  }
}

/** Poll job status: /api/render?jobId=... */
export async function GET(req: Request) {
  const jobId = new URL(req.url).searchParams.get("jobId");
  if (!jobId) return NextResponse.json({ error: "jobId is required" }, { status: 400 });

  try {
    const res = await fetch(service() + "/jobs/" + encodeURIComponent(jobId), {
      headers: authHeaders(),
      cache: "no-store",
    });
    const text = await res.text();
    if (!res.ok) {
      return NextResponse.json({ error: text.slice(0, 500) }, { status: res.status });
    }
    return NextResponse.json(JSON.parse(text));
  } catch (e: any) {
    return NextResponse.json(
      { error: "Cannot reach the renderer: " + (e?.message ?? e) },
      { status: 502 },
    );
  }
}
