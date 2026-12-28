import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { errorResponse, principal } from "@/lib/access";
import { deleteAccount, SESSION_COOKIE, signOut } from "@/lib/auth";
import { deleteAllClassData, exportClassData } from "@/lib/class/store";
import { deleteAllFor, exportFor } from "@/lib/library";
import { cancel } from "@/lib/pipeline";
import { revokeAll } from "@/lib/shares";
import * as store from "@/lib/store";
import * as traces from "@/lib/trace/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Everything stored for this person (every browser linked to their account), as one JSON download. */
export async function GET() {
  try {
    const p = await principal();
    const lessons = await Promise.all((await store.list(p.ownerIds, 10_000)).map((s) => store.read(s.id).catch(() => null)));
    const own = await traces.listFor(p.ownerIds, 10_000);
    const body = JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        account: p.user ? { email: p.user.email, name: p.user.name, createdAt: p.user.createdAt } : null,
        lessons: lessons.filter(Boolean),
        traces: own,
        classes: exportClassData(p.ownerIds),
        ...exportFor(p.ownerIds),
      },
      null,
      2,
    );
    return new NextResponse(body, {
      headers: { "Content-Type": "application/json", "Content-Disposition": 'attachment; filename="slate-export.json"' },
    });
  } catch (e) {
    return errorResponse(e);
  }
}

/**
 * Delete every lesson, trace, collection, class and practice record, and revoke every
 * share link. With ?account=1 the account itself goes too. Cannot be undone.
 */
export async function DELETE(req: Request) {
  try {
    const p = await principal();
    for (const s of await store.list(p.ownerIds, 10_000)) {
      cancel(s.id);
      revokeAll({ type: "lesson", id: s.id });
      await store.remove(s.id);
    }
    await traces.removeAllFor(p.ownerIds);
    deleteAllClassData(p.ownerIds);
    deleteAllFor(p.ownerIds, p.user?.id ?? null);
    const res = NextResponse.json({ ok: true });
    if (p.user && new URL(req.url).searchParams.has("account")) {
      const jar = await cookies();
      signOut(jar.get(SESSION_COOKIE)?.value);
      deleteAccount(p.user.id);
      res.cookies.delete(SESSION_COOKIE);
      res.cookies.delete("slate_owner");
    }
    return res;
  } catch (e) {
    return errorResponse(e);
  }
}
