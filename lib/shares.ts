/**
 * Share links: the only way anyone but the owner sees a lesson or a
 * collection. A link is a random 128-bit token (never the resource id), so
 * links cannot be guessed from each other; it can expire, and revoking it
 * kills that one link without touching the others.
 *
 *   unlisted  anyone holding the link
 *   public    the same, and the page may be listed (sitemap, search engines)
 *
 * Traces keep their own token in the trace file (lib/trace/store.ts) for
 * links already handed out; new lesson and collection sharing lives here.
 */
import { randomBytes } from "node:crypto";
import { audit, getDb, now } from "./db";

export type ShareResource = "lesson" | "trace" | "collection";
export type ShareMode = "unlisted" | "public";

export type ShareLink = {
  id: string;
  token: string;
  resourceType: ShareResource;
  resourceId: string;
  mode: ShareMode;
  createdAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  views: number;
  active: boolean;
};

export const SHARE_TOKEN = /^[A-Za-z0-9_-]{22}$/;

function toLink(r: Record<string, unknown>): ShareLink {
  const expiresAt = r.expires_at ? String(r.expires_at) : null;
  const revokedAt = r.revoked_at ? String(r.revoked_at) : null;
  return {
    id: String(r.id),
    token: String(r.token),
    resourceType: String(r.resource_type) as ShareResource,
    resourceId: String(r.resource_id),
    mode: String(r.mode) as ShareMode,
    createdAt: String(r.created_at),
    expiresAt,
    revokedAt,
    views: Number(r.views ?? 0),
    active: !revokedAt && (!expiresAt || Date.parse(expiresAt) > Date.now()),
  };
}

export function createShare(
  ownerId: string,
  resource: { type: ShareResource; id: string },
  opts: { mode?: ShareMode; expiresInDays?: number | null; userId?: string | null } = {},
): ShareLink {
  const id = "sh_" + randomBytes(9).toString("base64url");
  const token = randomBytes(16).toString("base64url");
  const expires = opts.expiresInDays ? new Date(Date.now() + opts.expiresInDays * 86_400_000).toISOString() : null;
  getDb()
    .prepare("INSERT INTO share_links (id, token, resource_type, resource_id, owner_id, mode, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .run(id, token, resource.type, resource.id, ownerId, opts.mode ?? "unlisted", now(), expires);
  audit("share.created", { ownerId, userId: opts.userId }, resource, `${opts.mode ?? "unlisted"}${expires ? " until " + expires : ""}`);
  return linksFor(resource).find((l) => l.id === id)!;
}

export function linksFor(resource: { type: ShareResource; id: string }): ShareLink[] {
  return getDb()
    .prepare("SELECT * FROM share_links WHERE resource_type = ? AND resource_id = ? ORDER BY created_at DESC")
    .all(resource.type, resource.id)
    .map(toLink);
}

export function hasActiveShare(resource: { type: ShareResource; id: string }) {
  return linksFor(resource).some((l) => l.active);
}

/** The live link for a token, or null when unknown, revoked or expired. */
export function resolveShare(token: string | null | undefined, type?: ShareResource): ShareLink | null {
  if (!token || !SHARE_TOKEN.test(token)) return null;
  const r = getDb().prepare("SELECT * FROM share_links WHERE token = ?").get(token);
  if (!r) return null;
  const link = toLink(r);
  if (!link.active || (type && link.resourceType !== type)) return null;
  return link;
}

export function countView(linkId: string) {
  getDb().prepare("UPDATE share_links SET views = views + 1 WHERE id = ?").run(linkId);
}

/** Revoke one link. Only links of the given owners can be revoked. */
export function revokeShare(linkId: string, ownerIds: string[], userId?: string | null): boolean {
  const r = getDb().prepare("SELECT * FROM share_links WHERE id = ?").get(linkId);
  if (!r || !ownerIds.includes(String(r.owner_id))) return false;
  getDb().prepare("UPDATE share_links SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL").run(now(), linkId);
  audit("share.revoked", { ownerId: String(r.owner_id), userId }, { type: String(r.resource_type), id: String(r.resource_id) });
  return true;
}

/** Revoke every link to a resource (on delete, or "stop sharing"). */
export function revokeAll(resource: { type: ShareResource; id: string }) {
  getDb().prepare("UPDATE share_links SET revoked_at = ? WHERE resource_type = ? AND resource_id = ? AND revoked_at IS NULL").run(now(), resource.type, resource.id);
}

/** Public links, for the sitemap. */
export function publicLinks(): ShareLink[] {
  return getDb()
    .prepare("SELECT * FROM share_links WHERE mode = 'public' AND revoked_at IS NULL")
    .all()
    .map(toLink)
    .filter((l) => l.active);
}
