/** The session cookie, set and cleared the same way by every auth route. */
import type { NextResponse } from "next/server";
import { SESSION_COOKIE } from "./auth";

function secure(req: Request) {
  return new URL(req.url).protocol === "https:" || req.headers.get("x-forwarded-proto") === "https";
}

export function setSession(res: NextResponse, req: Request, token: string, expires: Date) {
  res.cookies.set(SESSION_COOKIE, token, { httpOnly: true, sameSite: "lax", path: "/", expires, secure: secure(req) });
}

export function clearSession(res: NextResponse) {
  res.cookies.set(SESSION_COOKIE, "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });
}

/** A fresh anonymous identity for this browser: after sign-out, the next person starts empty. */
export function rotateOwner(res: NextResponse, req: Request) {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  const id = Buffer.from(bytes).toString("base64url");
  res.cookies.set("slate_owner", id, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 400, secure: secure(req) });
}
