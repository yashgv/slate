/** Shared request handling for "list / create share links" on any resource. */
import { NextResponse } from "next/server";
import { z } from "zod";
import type { Principal } from "./access";
import { hit } from "./ratelimit";
import { createShare, linksFor, type ShareLink, type ShareResource } from "./shares";

export const ShareBody = z.object({
  mode: z.enum(["unlisted", "public"]).default("unlisted"),
  /** null: never expires. */
  expiresInDays: z.union([z.literal(1), z.literal(7), z.literal(30), z.literal(90)]).nullable().default(null),
});

/** The path a link opens, per resource. */
export function sharePath(link: Pick<ShareLink, "resourceType" | "token">) {
  return (link.resourceType === "collection" ? "/c/" : link.resourceType === "trace" ? "/s/" : "/l/") + link.token;
}

const out = (l: ShareLink) => ({ ...l, path: sharePath(l) });

export function listShares(resource: { type: ShareResource; id: string }) {
  return NextResponse.json({ links: linksFor(resource).map(out) });
}

export async function createShareFrom(req: Request, p: Principal, resource: { type: ShareResource; id: string }) {
  hit("write", p.ownerId);
  const body = ShareBody.parse(await req.json().catch(() => ({})));
  const link = createShare(p.ownerId, resource, { ...body, userId: p.user?.id });
  return NextResponse.json({ link: out(link), links: linksFor(resource).map(out) }, { status: 201 });
}
