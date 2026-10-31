/**
 * Accounts, ownership, sharing, collections and progress, against a real
 * SQLite database in a temporary DATA_DIR. These are the rules that keep one
 * person's work private from another's.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "slate-accounts-"));

const auth = await import("@/lib/auth");
const shares = await import("@/lib/shares");
const library = await import("@/lib/library");
const { conceptProgress } = await import("@/lib/progress");
const { getDb, MIGRATIONS } = await import("@/lib/db");

const A = "owner_aaaaaaaaaaaaaaaaaaaaaaaa";
const A2 = "owner_bbbbbbbbbbbbbbbbbbbbbbbb";
const STRANGER = "owner_zzzzzzzzzzzzzzzzzzzzzzzz";

describe("database", () => {
  it("applies every migration once, with foreign keys on", () => {
    const d = getDb();
    expect(d.prepare("SELECT COUNT(*) AS n FROM schema_migrations").get()!.n).toBe(MIGRATIONS.length);
    expect(d.prepare("PRAGMA foreign_keys").get()!.foreign_keys).toBe(1);
  });
});

describe("accounts", () => {
  let token = "";
  beforeAll(async () => {
    token = (await auth.signUp({ email: "Ada@Example.com", password: "a long enough password" }, A)).token;
  });

  it("stores a scrypt hash, never the password, and only a hash of the session token", () => {
    const u = getDb().prepare("SELECT password_hash FROM users WHERE email = ?").get("ada@example.com")!;
    expect(String(u.password_hash)).toMatch(/^scrypt\$/);
    expect(String(u.password_hash)).not.toContain("a long enough password");
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM sessions WHERE token_hash = ?").get(token)!.n).toBe(0);
    expect(auth.userForSession(token)?.email).toBe("ada@example.com");
  });

  it("rejects short passwords, duplicate emails (case-insensitive) and wrong passwords", async () => {
    await expect(auth.signUp({ email: "b@example.com", password: "short" }, STRANGER)).rejects.toThrow();
    await expect(auth.signUp({ email: "ADA@example.com", password: "another long password" }, STRANGER)).rejects.toThrow(/already exists/);
    await expect(auth.signIn({ email: "ada@example.com", password: "wrong password!!" }, STRANGER)).rejects.toThrow(/don't match/);
    await expect(auth.signIn({ email: "nobody@example.com", password: "wrong password!!" }, STRANGER)).rejects.toThrow(/don't match/);
  });

  it("signing in on a second browser links it: the user owns both browsers' work", async () => {
    await auth.signIn({ email: "ada@example.com", password: "a long enough password" }, A2);
    const user = auth.userForSession(token)!;
    expect(auth.ownersOf(user.id).sort()).toEqual([A, A2].sort());
    expect(auth.userOfOwner(STRANGER)).toBeNull();
  });

  it("a browser already linked to one user cannot be taken over by another", async () => {
    await auth.signUp({ email: "eve@example.com", password: "eve's long password" }, "owner_eeeeeeeeeeeeeeeeeeeeeeee");
    const eve = getDb().prepare("SELECT id FROM users WHERE email = 'eve@example.com'").get()!.id as string;
    auth.linkOwner(A, eve);
    expect(auth.ownersOf(eve)).not.toContain(A);
  });

  it("sign-out ends the session; a password change ends every session", async () => {
    const s2 = (await auth.signIn({ email: "ada@example.com", password: "a long enough password" }, A)).token;
    auth.signOut(s2);
    expect(auth.userForSession(s2)).toBeNull();
    const user = auth.userForSession(token)!;
    const fresh = await auth.changePassword(user.id, "a long enough password", "a new long password");
    expect(auth.userForSession(token)).toBeNull();
    expect(auth.userForSession(fresh.token)?.id).toBe(user.id);
  });

  it("garbage tokens never reach the database", () => {
    expect(auth.userForSession("'; DROP TABLE users; --")).toBeNull();
    expect(auth.userForSession(undefined)).toBeNull();
  });
});

describe("share links", () => {
  it("resolve while live, and stop at revocation or expiry", () => {
    const link = shares.createShare(A, { type: "lesson", id: "lessonAAAAAA" }, { mode: "unlisted", expiresInDays: 7 });
    expect(link.token).toMatch(shares.SHARE_TOKEN);
    expect(shares.resolveShare(link.token, "lesson")?.resourceId).toBe("lessonAAAAAA");
    expect(shares.resolveShare(link.token, "collection")).toBeNull();
    expect(shares.revokeShare(link.id, [STRANGER])).toBe(false);
    expect(shares.resolveShare(link.token, "lesson")).not.toBeNull();
    expect(shares.revokeShare(link.id, [A])).toBe(true);
    expect(shares.resolveShare(link.token, "lesson")).toBeNull();

    const old = shares.createShare(A, { type: "lesson", id: "lessonBBBBBB" }, { expiresInDays: 1 });
    getDb().prepare("UPDATE share_links SET expires_at = ? WHERE id = ?").run(new Date(Date.now() - 1000).toISOString(), old.id);
    expect(shares.resolveShare(old.token)).toBeNull();
  });

  it("revoking one link leaves the others working", () => {
    const one = shares.createShare(A, { type: "lesson", id: "lessonCCCCCC" });
    const two = shares.createShare(A, { type: "lesson", id: "lessonCCCCCC" });
    shares.revokeShare(one.id, [A]);
    expect(shares.resolveShare(two.token)).not.toBeNull();
    expect(shares.hasActiveShare({ type: "lesson", id: "lessonCCCCCC" })).toBe(true);
  });

  it("shared-with-me lists only other people's live links", () => {
    const link = shares.createShare(A, { type: "lesson", id: "lessonDDDDDD" });
    library.recordView(STRANGER, { type: "lesson", id: "lessonDDDDDD" }, "Derivatives", link.id);
    library.recordView(A, { type: "lesson", id: "lessonDDDDDD" }, "Derivatives", link.id);
    expect(library.sharedWithMe([STRANGER]).map((v) => v.id)).toEqual(["lessonDDDDDD"]);
    expect(library.sharedWithMe([A])).toEqual([]);
    shares.revokeShare(link.id, [A]);
    expect(library.sharedWithMe([STRANGER])).toEqual([]);
  });
});

describe("collections", () => {
  it("belong to their owner only; reorder, remove and delete", () => {
    const c = library.createCollection(A, { name: "Calculus" });
    expect(library.getCollection(c.id, [STRANGER])).toBeNull();
    expect(library.addToCollection(c.id, [STRANGER], { type: "lab", id: "descent" })).toBeNull();
    library.addToCollection(c.id, [A], { type: "lab", id: "descent" });
    library.addToCollection(c.id, [A], { type: "lab", id: "tangent" });
    library.addToCollection(c.id, [A], { type: "lab", id: "tangent" });
    expect(library.getCollection(c.id, [A])!.items.map((i) => i.id)).toEqual(["descent", "tangent"]);
    library.reorderCollection(c.id, [A], [{ type: "lab", id: "tangent" }, { type: "lab", id: "descent" }]);
    expect(library.getCollection(c.id, [A])!.items.map((i) => i.id)).toEqual(["tangent", "descent"]);
    expect(() => library.createCollection(A, { name: "   " })).toThrow();
    expect(library.deleteCollection(c.id, [STRANGER])).toBe(false);
    expect(library.deleteCollection(c.id, [A])).toBe(true);
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM collection_items WHERE collection_id = ?").get(c.id)!.n).toBe(0);
  });
});

describe("progress comes only from independent work", () => {
  const base = { source: { type: "lab" as const, id: "descent" }, domain: "ai", concept: "gradient-descent", kind: "predict" };
  it("climbs practising -> solved once -> secure, and help never counts", () => {
    const P = "owner_pppppppppppppppppppppppp";
    library.recordAttempt(P, { ...base, itemId: "q1", correct: false, independent: true });
    library.recordAttempt(P, { ...base, itemId: "q1", correct: true, independent: false });
    expect(conceptProgress(library.attemptsOf([P]))[0].state).toBe("practising");
    library.recordAttempt(P, { ...base, itemId: "q2", correct: true, independent: true });
    library.recordAttempt(P, { ...base, itemId: "q2", correct: true, independent: true });
    expect(conceptProgress(library.attemptsOf([P]))[0].state).toBe("solved-once");
    library.recordAttempt(P, { ...base, itemId: "q3", correct: true, independent: true });
    const [c] = conceptProgress(library.attemptsOf([P]));
    expect(c.state).toBe("secure");
    expect(c.items).toBe(2);
    expect(library.attemptsOf([STRANGER])).toEqual([]);
  });

  it("delete-everything removes the ledger, views and collections and revokes links", () => {
    const D = "owner_dddddddddddddddddddddddd";
    library.recordAttempt(D, { ...base, itemId: "x", correct: true, independent: true });
    library.createCollection(D, { name: "Mine" });
    const link = shares.createShare(D, { type: "lesson", id: "lessonEEEEEE" });
    library.deleteAllFor([D], null);
    expect(library.attemptsOf([D])).toEqual([]);
    expect(library.listCollections([D])).toEqual([]);
    expect(shares.resolveShare(link.token)).toBeNull();
  });
});
