import { NextResponse, type NextRequest } from "next/server";

// Edge-cheap gate: redirects cookie-less visitors to /login. Real session validation
// (DB lookup, expiry, membership) happens server-side in getSession().
const PUBLIC = ["/login", "/signup"];
const PUBLIC_PREFIX = ["/join/"];

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const hasCookie = req.cookies.has("lk_session");
  if (!hasCookie && !pathname.startsWith("/api") && !PUBLIC.includes(pathname) && !PUBLIC_PREFIX.some((p) => pathname.startsWith(p))) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }
  // Tell the server which path was asked for (set here, so a caller can't supply their own): briefing-only readers are held to one page.
  const headers = new Headers(req.headers);
  headers.set("x-pathname", pathname);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  // API routes pass straight through (they return 401 JSON themselves) but still get the path header.
  matcher: ["/((?!_next|favicon.ico).*)"],
};
