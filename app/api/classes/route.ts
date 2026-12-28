import { NextResponse } from "next/server";
import { errorResponse, principal } from "@/lib/access";
import { createClass, listClasses } from "@/lib/class/store";
import { hit } from "@/lib/ratelimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json({ classes: listClasses((await principal()).ownerIds) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: Request) {
  try {
    const p = await principal();
    hit("write", p.ownerId);
    return NextResponse.json({ class: createClass(p.ownerId, p.ownerIds, await req.json()) }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
