/**
 * Accounts: email + password, optional. Slate works without one (the browser
 * identity in lib/access.ts owns what it makes); signing up or in links the
 * current browser to the account, so everything made there, before or after,
 * belongs to the user on every browser they sign in from.
 *
 *   passwords  scrypt (N=2^15, r=8, p=1), 16-byte salt, constant-time compare
 *   sessions   32 random bytes in an httpOnly SameSite=Lax cookie; only the
 *              SHA-256 of the token is stored. 30 days, sliding.
 *   sign-out   deletes the session and rotates the browser identity, so the
 *              next person on a shared computer starts with nothing.
 */
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";
import { audit, getDb, now, tx } from "./db";

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number, opts: object) => Promise<Buffer>;
const SCRYPT = { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export const SESSION_COOKIE = "slate_session";
export const SESSION_DAYS = 30;
const SESSION_TOKEN = /^[A-Za-z0-9_-]{43}$/;

export const Email = z.string().trim().toLowerCase().email("Enter a valid email address.").max(254);
export const Password = z
  .string()
  .min(10, "Use at least 10 characters.")
  .max(200, "That password is too long.");

export type User = { id: string; email: string; name: string; createdAt: string };

export class AuthError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password.normalize("NFKC"), salt, 32, SCRYPT);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString("base64url")}$${key.toString("base64url")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algo, n, r, p, salt, key] = stored.split("$");
  if (algo !== "scrypt" || !salt || !key) return false;
  const expected = Buffer.from(key, "base64url");
  const got = await scrypt(password.normalize("NFKC"), Buffer.from(salt, "base64url"), expected.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
    maxmem: SCRYPT.maxmem,
  });
  return got.length === expected.length && timingSafeEqual(got, expected);
}

// Spent on unknown emails too, so response time does not reveal which emails have accounts.
let dummyHash: Promise<string> | null = null;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
const newUserId = () => "u_" + randomBytes(12).toString("base64url");

function toUser(r: Record<string, unknown>): User {
  return { id: String(r.id), email: String(r.email), name: String(r.name ?? ""), createdAt: String(r.created_at) };
}

/** Records a browser identity (idempotent) and, when given, links it to a user. */
export function linkOwner(ownerId: string, userId: string | null) {
  const d = getDb();
  d.prepare("INSERT INTO owners (id, user_id, created_at, linked_at) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO NOTHING").run(
    ownerId,
    userId,
    now(),
    userId ? now() : null,
  );
  if (userId) d.prepare("UPDATE owners SET user_id = ?, linked_at = ? WHERE id = ? AND (user_id IS NULL OR user_id = ?)").run(userId, now(), ownerId, userId);
}

/** Every browser identity that belongs to this user. */
export function ownersOf(userId: string): string[] {
  return getDb()
    .prepare("SELECT id FROM owners WHERE user_id = ?")
    .all(userId)
    .map((r) => String(r.id));
}

/** The user a browser identity is linked to, if any. */
export function userOfOwner(ownerId: string): string | null {
  const r = getDb().prepare("SELECT user_id FROM owners WHERE id = ?").get(ownerId);
  return r?.user_id ? String(r.user_id) : null;
}

function createSession(userId: string): { token: string; expires: Date } {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  getDb()
    .prepare("INSERT INTO sessions (token_hash, user_id, created_at, expires_at, last_seen_at) VALUES (?, ?, ?, ?, ?)")
    .run(hashToken(token), userId, now(), expires.toISOString(), now());
  return { token, expires };
}

export async function signUp(input: { email: string; password: string; name?: string }, ownerId: string) {
  const email = Email.parse(input.email);
  const password = Password.parse(input.password);
  const name = (input.name ?? "").trim().slice(0, 80);
  const hash = await hashPassword(password);
  const id = newUserId();
  try {
    tx((d) => {
      d.prepare("INSERT INTO users (id, email, password_hash, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)").run(id, email, hash, name, now(), now());
    });
  } catch (e: any) {
    if (/UNIQUE/i.test(String(e?.message))) throw new AuthError("An account with that email already exists. Sign in instead.", 409);
    throw e;
  }
  linkOwner(ownerId, id);
  audit("account.created", { userId: id, ownerId });
  return { user: { id, email, name, createdAt: now() } as User, ...createSession(id) };
}

export async function signIn(input: { email: string; password: string }, ownerId: string) {
  const email = Email.parse(input.email);
  const row = getDb().prepare("SELECT * FROM users WHERE email = ?").get(email);
  if (!row) {
    dummyHash ??= hashPassword("not-a-real-password");
    await verifyPassword(input.password, await dummyHash);
    audit("signin.failed", { ownerId }, undefined, "unknown email");
    throw new AuthError("That email and password don't match.", 401);
  }
  if (!(await verifyPassword(input.password, String(row.password_hash)))) {
    audit("signin.failed", { userId: String(row.id), ownerId });
    throw new AuthError("That email and password don't match.", 401);
  }
  const user = toUser(row);
  linkOwner(ownerId, user.id);
  audit("signin", { userId: user.id, ownerId });
  return { user, ...createSession(user.id) };
}

/** The signed-in user for a session token, sliding its expiry forward. */
export function userForSession(token: string | undefined | null): User | null {
  if (!token || !SESSION_TOKEN.test(token)) return null;
  const d = getDb();
  const row = d
    .prepare("SELECT u.*, s.expires_at AS s_expires, s.last_seen_at AS s_seen FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?")
    .get(hashToken(token));
  if (!row) return null;
  if (Date.parse(String(row.s_expires)) < Date.now()) {
    d.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token));
    return null;
  }
  // Touch at most once an hour: reads should not turn into a write on every request.
  if (Date.now() - Date.parse(String(row.s_seen)) > 3_600_000) {
    d.prepare("UPDATE sessions SET last_seen_at = ?, expires_at = ? WHERE token_hash = ?").run(
      now(),
      new Date(Date.now() + SESSION_DAYS * 86_400_000).toISOString(),
      hashToken(token),
    );
  }
  return toUser(row);
}

export function signOut(token: string | undefined | null) {
  if (!token) return;
  const d = getDb();
  const row = d.prepare("SELECT user_id FROM sessions WHERE token_hash = ?").get(hashToken(token));
  d.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token));
  if (row) audit("signout", { userId: String(row.user_id) });
}

export async function changePassword(userId: string, current: string, next: string) {
  const row = getDb().prepare("SELECT password_hash FROM users WHERE id = ?").get(userId);
  if (!row || !(await verifyPassword(current, String(row.password_hash)))) throw new AuthError("Your current password is not right.", 401);
  const hash = await hashPassword(Password.parse(next));
  tx((d) => {
    d.prepare("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?").run(hash, now(), userId);
    // Every other device must sign in again with the new password.
    d.prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
  });
  audit("password.changed", { userId });
  return createSession(userId);
}

/**
 * Deletes the account row and its sessions. The caller deletes the content
 * first (lessons, traces, collections, attempts of every linked identity).
 */
export function deleteAccount(userId: string) {
  tx((d) => {
    d.prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
    d.prepare("UPDATE owners SET user_id = NULL WHERE user_id = ?").run(userId);
    d.prepare("DELETE FROM users WHERE id = ?").run(userId);
  });
  audit("account.deleted", { userId });
}

/** Housekeeping: expired sessions. Cheap; run on sign-in. */
export function pruneSessions() {
  getDb().prepare("DELETE FROM sessions WHERE expires_at < ?").run(now());
}
