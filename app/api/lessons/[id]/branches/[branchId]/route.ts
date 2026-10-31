import { NextResponse } from "next/server";
import { errorResponse, HttpError, loadLesson } from "@/lib/access";
import { Busy, startClip } from "@/lib/pipeline";
import * as store from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string; branchId: string }> };

const BRANCH_ID = /^[A-Za-z0-9_-]{8}$/;

/** Render a "show it visually" branch's alternative scene as its own short clip. */
export async function POST(_req: Request, ctx: Ctx) {
  try {
    const { id, branchId } = await ctx.params;
    if (!BRANCH_ID.test(branchId)) throw new HttpError("No such explanation.", 404);
    const { lesson } = await loadLesson(id, "write");
    const branch = lesson.branches.find((b) => b.id === branchId);
    if (!branch) throw new HttpError("No such explanation.", 404);
    if (!branch.scene) throw new HttpError("This explanation has no scene to render.", 409);
    if (branch.clip?.status === "ready") throw new HttpError("Already rendered.", 409);
    try {
      startClip(id, branchId);
    } catch (e) {
      if (e instanceof Busy) throw new HttpError(e.message, 409);
      throw e;
    }
    return NextResponse.json({ ok: true }, { status: 202 });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  try {
    const { id, branchId } = await ctx.params;
    if (!BRANCH_ID.test(branchId)) throw new HttpError("No such explanation.", 404);
    const { lesson } = await loadLesson(id, "write");
    const branch = lesson.branches.find((b) => b.id === branchId);
    if (!branch) throw new HttpError("No such explanation.", 404);
    if (branch.clip?.status === "queued" || branch.clip?.status === "rendering") {
      throw new HttpError("Its scene is rendering. Cancel that first.", 409);
    }
    await store.update(id, (l) => {
      l.branches = l.branches.filter((b) => b.id !== branchId);
      return l;
    });
    if (branch.clip?.file) {
      await import("node:fs/promises").then((fs) => fs.rm(store.filePath(id, branch.clip!.file!), { force: true }));
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
