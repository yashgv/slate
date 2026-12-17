import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/lib/access";
import { DOMAIN_IDS } from "@/lib/domains";
import { galleryDomains, listGallery } from "@/lib/gallery";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Query = z.object({
  q: z.string().trim().max(300).default(""),
  domain: z.enum(DOMAIN_IDS).nullable().default(null),
  sort: z.enum(["popular", "new"]).default("popular"),
  limit: z.coerce.number().int().min(1).max(100).default(60),
  /** "related": the composer's "already explained" lookup (stricter matching, few results). */
  mode: z.enum(["browse", "related"]).default("browse"),
});

/** Public lessons: anyone may list them (they are already public through their links). */
export async function GET(req: Request) {
  try {
    const sp = new URL(req.url).searchParams;
    const q = Query.parse({
      q: sp.get("q") ?? undefined,
      domain: sp.get("domain") || null,
      sort: sp.get("sort") ?? undefined,
      limit: sp.get("limit") ?? undefined,
      mode: sp.get("mode") ?? undefined,
    });
    const related = q.mode === "related";
    const items = await listGallery({
      q: q.q,
      domain: q.domain,
      sort: q.sort,
      limit: related ? Math.min(q.limit, 3) : q.limit,
      minMatch: related ? 0.66 : 0.5,
    });
    return NextResponse.json(
      { items, domains: related ? [] : await galleryDomains() },
      { headers: { "cache-control": "public, max-age=30" } },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
