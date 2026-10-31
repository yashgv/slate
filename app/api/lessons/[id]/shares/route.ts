import { errorResponse, loadLesson, principal } from "@/lib/access";
import { createShareFrom, listShares } from "@/lib/share-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** This lesson's share links (owner only). */
export async function GET(_req: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    await loadLesson(id, "write");
    return listShares({ type: "lesson", id });
  } catch (e) {
    return errorResponse(e);
  }
}

/** A new link: unlisted or public, optionally expiring. Existing links are untouched. */
export async function POST(req: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    await loadLesson(id, "write");
    return await createShareFrom(req, await principal(), { type: "lesson", id });
  } catch (e) {
    return errorResponse(e);
  }
}
