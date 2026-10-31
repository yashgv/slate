/**
 * The learner's library, in the relational store (lib/db.ts):
 *
 *   views       what they opened: "Recently viewed" and "Shared with me"
 *   collections named, ordered groups of lessons, traces and labs
 *   attempts    every answer from any experience: the evidence progress is
 *               computed from (lib/progress.ts), never from views or time spent
 *
 * Every read takes the caller's identities (lib/access.ts ownerIds) and only
 * returns rows that belong to them.
 */
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { audit, getDb, now, tx } from "./db";

type Resource = { type: "lesson" | "trace" | "lab"; id: string };
const marks = (n: number) => Array.from({ length: n }, () => "?").join(", ");

// ---- views ---------------------------------------------------------------------

export function recordView(ownerId: string, resource: { type: string; id: string }, title: string, shareLinkId: string | null) {
  try {
    getDb()
      .prepare(
        `INSERT INTO views (owner_id, resource_type, resource_id, share_link_id, title, last_viewed_at) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(owner_id, resource_type, resource_id) DO UPDATE SET last_viewed_at = excluded.last_viewed_at, title = excluded.title,
           share_link_id = COALESCE(excluded.share_link_id, views.share_link_id)`,
      )
      .run(ownerId, resource.type, resource.id, shareLinkId, title.slice(0, 200), now());
  } catch {
    // A view that fails to record must never fail the page.
  }
}

export type ViewRow = { type: string; id: string; title: string; viewedAt: string; token: string | null; linkActive: boolean };

function viewRows(sql: string, params: unknown[]): ViewRow[] {
  return getDb()
    .prepare(sql)
    .all(...params)
    .map((r) => ({
      type: String(r.resource_type),
      id: String(r.resource_id),
      title: String(r.title),
      viewedAt: String(r.last_viewed_at),
      token: r.token ? String(r.token) : null,
      linkActive: Boolean(r.token) && !r.revoked_at && (!r.expires_at || Date.parse(String(r.expires_at)) > Date.now()),
    }));
}

export function recentViews(owners: string[], limit = 12): ViewRow[] {
  return viewRows(
    `SELECT v.*, s.token, s.revoked_at, s.expires_at FROM views v LEFT JOIN share_links s ON s.id = v.share_link_id
     WHERE v.owner_id IN (${marks(owners.length)}) ORDER BY v.last_viewed_at DESC LIMIT ?`,
    [...owners, limit],
  );
}

/** Things someone else shared that this person opened. A revoked or expired link drops out. */
export function sharedWithMe(owners: string[], limit = 100): ViewRow[] {
  return viewRows(
    `SELECT v.*, s.token, s.revoked_at, s.expires_at FROM views v JOIN share_links s ON s.id = v.share_link_id
     WHERE v.owner_id IN (${marks(owners.length)}) AND s.owner_id NOT IN (${marks(owners.length)})
     ORDER BY v.last_viewed_at DESC LIMIT ?`,
    [...owners, ...owners, limit],
  ).filter((v) => v.linkActive);
}

// ---- collections -------------------------------------------------------------------

export const CollectionInput = z.object({
  name: z.string().trim().min(1, "Give the collection a name.").max(120),
  description: z.string().trim().max(1000).default(""),
});

export type Collection = {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  items: { type: Resource["type"]; id: string; position: number; addedAt: string }[];
};

export function listCollections(owners: string[]): Collection[] {
  const d = getDb();
  const rows = d.prepare(`SELECT * FROM collections WHERE owner_id IN (${marks(owners.length)}) ORDER BY updated_at DESC`).all(...owners);
  if (!rows.length) return [];
  const items = d
    .prepare(`SELECT * FROM collection_items WHERE collection_id IN (${marks(rows.length)}) ORDER BY position, added_at`)
    .all(...rows.map((r) => r.id));
  return rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    description: String(r.description),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
    items: items
      .filter((i) => i.collection_id === r.id)
      .map((i) => ({ type: String(i.resource_type) as Resource["type"], id: String(i.resource_id), position: Number(i.position), addedAt: String(i.added_at) })),
  }));
}

export function getCollection(id: string, owners: string[] | null): Collection | null {
  const r = getDb().prepare("SELECT owner_id FROM collections WHERE id = ?").get(id);
  if (!r) return null;
  // null owners: read through a share link, already authorised by the caller.
  if (owners && !owners.includes(String(r.owner_id))) return null;
  return listCollections([String(r.owner_id)]).find((c) => c.id === id) ?? null;
}

/** The identities that own a collection: its creator's browser and, when linked, every browser of that user. */
export function collectionOwners(id: string): string[] {
  const d = getDb();
  const r = d.prepare("SELECT c.owner_id, o.user_id FROM collections c LEFT JOIN owners o ON o.id = c.owner_id WHERE c.id = ?").get(id);
  if (!r) return [];
  if (!r.user_id) return [String(r.owner_id)];
  return [String(r.owner_id), ...d.prepare("SELECT id FROM owners WHERE user_id = ?").all(r.user_id).map((x) => String(x.id))];
}

export function createCollection(ownerId: string, input: z.input<typeof CollectionInput>): Collection {
  const c = CollectionInput.parse(input);
  const id = "c_" + randomBytes(9).toString("base64url");
  getDb()
    .prepare("INSERT INTO collections (id, owner_id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(id, ownerId, c.name, c.description, now(), now());
  return getCollection(id, [ownerId])!;
}

export function updateCollection(id: string, owners: string[], input: Partial<z.input<typeof CollectionInput>>) {
  const existing = getCollection(id, owners);
  if (!existing) return null;
  const c = CollectionInput.parse({ name: input.name ?? existing.name, description: input.description ?? existing.description });
  getDb().prepare("UPDATE collections SET name = ?, description = ?, updated_at = ? WHERE id = ?").run(c.name, c.description, now(), id);
  return getCollection(id, owners);
}

export function deleteCollection(id: string, owners: string[]) {
  if (!getCollection(id, owners)) return false;
  tx((d) => {
    d.prepare("DELETE FROM collections WHERE id = ?").run(id);
    d.prepare("UPDATE share_links SET revoked_at = ? WHERE resource_type = 'collection' AND resource_id = ? AND revoked_at IS NULL").run(now(), id);
  });
  return true;
}

/** Add an item (the caller has checked the caller owns it), at the end. */
export function addToCollection(id: string, owners: string[], item: Resource) {
  if (!getCollection(id, owners)) return null;
  tx((d) => {
    const max = d.prepare("SELECT COALESCE(MAX(position), -1) AS m FROM collection_items WHERE collection_id = ?").get(id);
    d.prepare("INSERT OR IGNORE INTO collection_items (collection_id, resource_type, resource_id, position, added_at) VALUES (?, ?, ?, ?, ?)").run(
      id,
      item.type,
      item.id,
      Number(max?.m ?? -1) + 1,
      now(),
    );
    d.prepare("UPDATE collections SET updated_at = ? WHERE id = ?").run(now(), id);
  });
  return getCollection(id, owners);
}

export function removeFromCollection(id: string, owners: string[], item: Resource) {
  if (!getCollection(id, owners)) return null;
  getDb().prepare("DELETE FROM collection_items WHERE collection_id = ? AND resource_type = ? AND resource_id = ?").run(id, item.type, item.id);
  return getCollection(id, owners);
}

/** Reorder: `order` lists the collection's items in their new order. */
export function reorderCollection(id: string, owners: string[], order: Resource[]) {
  if (!getCollection(id, owners)) return null;
  tx((d) => {
    const set = d.prepare("UPDATE collection_items SET position = ? WHERE collection_id = ? AND resource_type = ? AND resource_id = ?");
    order.forEach((it, i) => set.run(i, id, it.type, it.id));
    d.prepare("UPDATE collections SET updated_at = ? WHERE id = ?").run(now(), id);
  });
  return getCollection(id, owners);
}

/** Collections that contain an item, for "remove from everywhere" when it is deleted. */
export function forgetItem(item: Resource) {
  getDb().prepare("DELETE FROM collection_items WHERE resource_type = ? AND resource_id = ?").run(item.type, item.id);
}

// ---- attempts ---------------------------------------------------------------------

export type AttemptInput = {
  source: { type: "lesson" | "trace" | "practice" | "lab"; id: string };
  itemId: string;
  domain: string;
  concept: string;
  kind: string;
  correct: boolean;
  /** False when hints were used, the answer was revealed, or it was a retry after seeing feedback. */
  independent: boolean;
  hints?: number;
};

export type Attempt = AttemptInput & { id: string; at: string };

export function recordAttempt(ownerId: string, a: AttemptInput) {
  const id = "a_" + randomBytes(9).toString("base64url");
  getDb()
    .prepare(
      `INSERT INTO practice_attempts (id, owner_id, source_type, source_id, item_id, domain, concept, kind, correct, independent, hints, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(id, ownerId, a.source.type, a.source.id, a.itemId, a.domain, a.concept.slice(0, 120), a.kind, a.correct ? 1 : 0, a.independent ? 1 : 0, a.hints ?? 0, now());
  return id;
}

export function attemptsOf(owners: string[], limit = 2000): Attempt[] {
  return getDb()
    .prepare(`SELECT * FROM practice_attempts WHERE owner_id IN (${marks(owners.length)}) ORDER BY created_at DESC LIMIT ?`)
    .all(...owners, limit)
    .map((r) => ({
      id: String(r.id),
      at: String(r.created_at),
      source: { type: String(r.source_type) as AttemptInput["source"]["type"], id: String(r.source_id) },
      itemId: String(r.item_id),
      domain: String(r.domain),
      concept: String(r.concept),
      kind: String(r.kind),
      correct: r.correct === 1 || r.correct === 1n,
      independent: r.independent === 1 || r.independent === 1n,
      hints: Number(r.hints),
    }));
}

/** Privacy: everything relational this person owns, gone. Lesson and trace files are removed by the caller. */
export function deleteAllFor(owners: string[], userId: string | null) {
  tx((d) => {
    const m = marks(owners.length);
    d.prepare(`DELETE FROM practice_attempts WHERE owner_id IN (${m})`).run(...owners);
    d.prepare(`DELETE FROM views WHERE owner_id IN (${m})`).run(...owners);
    d.prepare(`DELETE FROM collections WHERE owner_id IN (${m})`).run(...owners);
    d.prepare(`UPDATE share_links SET revoked_at = ? WHERE owner_id IN (${m}) AND revoked_at IS NULL`).run(now(), ...owners);
  });
  audit("data.deleted", { userId, ownerId: owners[0] });
}

/** Privacy export: the relational half of "download my data". */
export function exportFor(owners: string[]) {
  const d = getDb();
  const m = marks(owners.length);
  return {
    collections: listCollections(owners),
    attempts: attemptsOf(owners, 100_000),
    views: d.prepare(`SELECT resource_type, resource_id, title, last_viewed_at FROM views WHERE owner_id IN (${m})`).all(...owners),
    shareLinks: d.prepare(`SELECT resource_type, resource_id, mode, created_at, expires_at, revoked_at, views FROM share_links WHERE owner_id IN (${m})`).all(...owners),
  };
}
