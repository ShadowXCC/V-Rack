import { NextResponse, type NextRequest } from "next/server";

/**
 * A cheap redirect, not an authorisation check.
 *
 * This only looks at whether a session cookie is present, so a signed-out
 * visitor gets bounced to the login form without rendering an admin page. It
 * deliberately does not touch the database: keeping the proxy free of queries
 * keeps it fast, and a check here would be the wrong place for the real one
 * anyway, because server actions are invoked directly and must guard
 * themselves regardless of what any proxy decided.
 *
 * The authoritative checks are `requireAdmin()` in the (dashboard) layout and
 * `adminAction()` on every mutation. A forged cookie gets past this and then
 * fails properly one layer down.
 */

const SESSION_COOKIE = "vrack_session";

const PUBLIC_ADMIN_PATHS = ["/admin/login", "/admin/setup"];

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (PUBLIC_ADMIN_PATHS.some((path) => pathname.startsWith(path))) {
    return NextResponse.next();
  }

  if (!request.cookies.has(SESSION_COOKIE)) {
    const url = request.nextUrl.clone();
    url.pathname = "/admin/login";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*"],
};
