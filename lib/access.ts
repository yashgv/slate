/**
 * Who may do what. The principal is the browser identity (the slate_owner
 * cookie) plus, when signed in, the user it is linked to: a user owns what
 * every one of their browsers made (lib/auth.ts).
 *
 * The owner may do anything with a lesson; anyone else may only view it
 * through a live share link (lib/shares.ts), and never sees its code or
 * answers. Unknown, private and revoked all answer 404, so ids cannot be probed.
 */
import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { AuthError, linkOwner, ownersOf, SESSION_COOKIE, userForSession, type User } from "./auth";
import { ClassError } from "./class/store";
import { LESSON_ID, type Lesson } from "./lesson";
import { log, publicError } from "./log";
import { countView, resolveShare, type ShareLink } from "./shares";
import * as store from "./store";

const VALID = /^[A-Za-z0-9_-]{22,64}$/;
export const SHARE_HEADER = "x-slate-share";

export class HttpError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function ownerId(): Promise<string> {
  const fromCookie = (await cookies()).get("slate_owner")?.value;
  if (fromCookie && VALID.test(fromCookie)) return fromCookie;
  // First visit: middleware put the new id here (and dropped any client copy).
  const fromHeader = (await headers()).get("x-slate-owner");
  if (fromHeader && VALID.test(fromHeader)) return fromHeader;
  throw new HttpError("No session. Reload the page.", 401);
}

export type Principal = { ownerId: string; user: User | null; ownerIds: string[] };

/** The caller: browser identity, signed-in user (if any) and every identity they own. */
export async function principal(): Promise<Principal> {
  const owner = await ownerId();
  const user = userForSession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!user) return { ownerId: owner, user: null, ownerIds: [owner] };
  // A browser that signed in earlier is linked already; this also links one whose cookie was reset.
  linkOwner(owner, user.id);
  return { ownerId: owner, user, ownerIds: [...new Set([owner, ...ownersOf(user.id)])] };
}

/** Every identity the caller owns: what listings and ownership checks use. */
export async function ownerIds(): Promise<string[]> {
  return (await principal()).ownerIds;
}

export async function requireUser(): Promise<Principal & { user: User }> {
  const p = await principal();
  if (!p.user) throw new HttpError("Sign in first.", 401);
  return p as Principal & { user: User };
}

export async function loadLesson(
  id: string,
  mode: "read" | "write",
  shareToken?: string | null,
): Promise<{ lesson: Lesson; isOwner: boolean; owner: string; share: ShareLink | null }> {
  if (!LESSON_ID.test(id)) throw new HttpError("Lesson not found.", 404);
  const p = await principal();
  let lesson: Lesson;
  try {
    lesson = await store.read(id);
  } catch (e) {
    if (e instanceof store.NotFound) throw new HttpError("Lesson not found.", 404);
    throw e;
  }
  const isOwner = p.ownerIds.includes(lesson.owner);
  if (isOwner) return { lesson, isOwner, owner: p.ownerId, share: null };
  if (mode === "read") {
    const token = shareToken ?? (await headers()).get(SHARE_HEADER);
    const link = resolveShare(token, "lesson");
    if (link && link.resourceId === id) return { lesson, isOwner: false, owner: p.ownerId, share: link };
  }
  throw new HttpError("Lesson not found.", 404);
}

/** Counts a share-link visit at most once per page load (the page's first GET). */
export function noteShareView(link: ShareLink | null) {
  if (link) countView(link.id);
}

/** Uniform JSON error responses: expected errors keep their status, the rest are logged and generic. */
export function errorResponse(e: unknown, fallback = "Request failed.") {
  if (e instanceof HttpError || e instanceof AuthError || e instanceof ClassError) return NextResponse.json({ error: e.message }, { status: e.status });
  if (e instanceof SyntaxError) return NextResponse.json({ error: "Bad request." }, { status: 400 });
  if ((e as any)?.name === "ZodError") {
    return NextResponse.json({ error: "Bad request: " + (e as any).issues?.[0]?.message }, { status: 400 });
  }
  log.error("api.error", { error: (e as any)?.message, name: (e as any)?.name });
  const status = /OpenRouter|Gemini|models? failed|daily free-model/i.test(String((e as any)?.message)) ? 502 : 500;
  return NextResponse.json({ error: publicError(e, fallback) }, { status });
}
