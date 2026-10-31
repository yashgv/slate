import { errorResponse, HttpError, principal } from "@/lib/access";
import { getCollection } from "@/lib/library";
import { createShareFrom, listShares } from "@/lib/share-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    if (!getCollection(id, (await principal()).ownerIds)) throw new HttpError("Collection not found.", 404);
    return listShares({ type: "collection", id });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const p = await principal();
    if (!getCollection(id, p.ownerIds)) throw new HttpError("Collection not found.", 404);
    return await createShareFrom(req, p, { type: "collection", id });
  } catch (e) {
    return errorResponse(e);
  }
}
