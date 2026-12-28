import { NextResponse, type NextRequest } from "next/server";

/** Anonymous identity: lessons belong to the browser that made them (lib/access.ts). */
const OWNER_COOKIE = "slate_owner";
const OWNER_HEADER = "x-slate-owner";
const VALID = /^[A-Za-z0-9_-]{22,64}$/;

function newOwner() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * 1. Optional password gate. When SLATE_PASSWORD is set, every page and API
 *    route asks for it (HTTP Basic auth; any username). A public instance would
 *    otherwise let anyone spend the OpenRouter quota and the render CPU.
 * 2. CSRF refusal and a per-request Content Security Policy (below).
 * 3. An owner cookie, so a learner's lessons are private to their browser
 *    without an account. On the first visit the new id also travels to the
 *    route handler in a request header (the cookie only arrives next time);
 *    any client-sent copy of that header is dropped, so it cannot be spoofed.
 */
/**
 * The public face of the product needs no password: the landing page (its
 * demo runs in the browser), privacy, shared explanations and their embeds,
 * share images, and the share API a recipient uses to try the challenge.
 * Students join a warm-up with the code on the board, so that needs none either.
 */
const PUBLIC = /^\/(privacy|demo|join(\/[^/]+)?|api\/join\/[^/]+|gallery|api\/gallery|s\/[^/]+(\/opengraph-image[^/]*)?|l\/[^/]+|c\/[^/]+|embed\/[^/]+|api\/share\/[^/]+|api\/shared\/[^/]+|api\/events|opengraph-image[^/]*|examples\/[^/]+|icon\.svg|sitemap\.xml|robots\.txt)?$/;

/** A shared lesson's own API reads carry their share token; the route checks it. */
function sharedLessonRead(req: NextRequest) {
  return (
    req.method === "GET" &&
    /^\/api\/lessons\/[A-Za-z0-9_-]{12}(\/files\/[^/]+)?$/.test(req.nextUrl.pathname) &&
    Boolean(req.headers.get("x-slate-share") || req.nextUrl.searchParams.get("share"))
  );
}

/**
 * CSRF: a state-changing API request must come from Slate's own pages. Browsers
 * send Sec-Fetch-Site and Origin on cross-site requests; either one pointing
 * elsewhere is refused. (Cookies are SameSite=Lax as a second line.)
 */
function crossSiteWrite(req: NextRequest) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method) || !req.nextUrl.pathname.startsWith("/api/")) return false;
  if (req.headers.get("sec-fetch-site") === "cross-site") return true;
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try {
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    return new URL(origin).host !== host;
  } catch {
    return true;
  }
}

/**
 * Content Security Policy, per request: scripts only from Slate itself plus
 * inline scripts carrying this request's nonce (Next.js reads it from the
 * request header and applies it to its own scripts). Embeds may be framed
 * anywhere; every other page only by Slate.
 */
function csp(nonce: string, path: string) {
  const dev = process.env.NODE_ENV !== "production";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "font-src 'self' data:",
    `connect-src 'self'${dev ? " ws:" : ""}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    path.startsWith("/embed/") ? "frame-ancestors *" : "frame-ancestors 'self'",
  ].join("; ");
}

export function middleware(req: NextRequest) {
  const password = process.env.SLATE_PASSWORD;
  if (crossSiteWrite(req)) return NextResponse.json({ error: "Cross-site request refused." }, { status: 403 });

  if (password && !PUBLIC.test(req.nextUrl.pathname) && !sharedLessonRead(req)) {
    const header = req.headers.get("authorization") ?? "";
    let ok = false;
    if (header.startsWith("Basic ")) {
      try {
        const decoded = atob(header.slice(6));
        ok = decoded.slice(decoded.indexOf(":") + 1) === password;
      } catch {
        /* malformed header: fall through to the challenge */
      }
    }
    if (!ok) {
      return new NextResponse("Password required", {
        status: 401,
        headers: { "WWW-Authenticate": 'Basic realm="Slate", charset="UTF-8"' },
      });
    }
  }

  const headers = new Headers(req.headers);
  headers.delete(OWNER_HEADER);
  const nonce = newOwner().slice(0, 22);
  const policy = csp(nonce, req.nextUrl.pathname);
  headers.set("x-nonce", nonce);
  headers.set("content-security-policy", policy);
  const existing = req.cookies.get(OWNER_COOKIE)?.value;
  if (existing && VALID.test(existing)) {
    const res = NextResponse.next({ request: { headers } });
    res.headers.set("content-security-policy", policy);
    return res;
  }

  const owner = newOwner();
  headers.set(OWNER_HEADER, owner);
  const res = NextResponse.next({ request: { headers } });
  res.headers.set("content-security-policy", policy);
  res.cookies.set(OWNER_COOKIE, owner, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 400,
    secure: req.nextUrl.protocol === "https:" || req.headers.get("x-forwarded-proto") === "https",
  });
  return res;
}

export const config = {
  // Everything except Next's own static assets.
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
