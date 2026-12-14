import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/db/mock/mock-client";
import { MARKETING_SITE_ENABLED } from "@/lib/site-flags";

/** Request header carrying the pathname to the portal layout, which enforces
 *  screens hidden in Settings (it can read the DB; middleware cannot). */
export const PATHNAME_HEADER = "x-portal-pathname";

// Enforces access: unauthenticated users are pushed to /login (remembering
// where they were headed via ?next=), and signed-in users are bounced off
// /login.
//
// DEMO MODE: middleware runs in its own bundle and cannot see the in-memory
// DB, so "signed in" = the session cookie is present. The portal layout then
// resolves the cookie to an account and shows AccessPending if it's stale.
export async function updateSession(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const signedIn = !!request.cookies.get(SESSION_COOKIE)?.value;

  // Marketing site hidden: any public page (incl. "/") lands on the portal.
  if (!MARKETING_SITE_ENABLED && !pathname.startsWith("/portal") && pathname !== "/login") {
    return redirect(signedIn ? "/portal" : "/login", request);
  }

  if (!signedIn && pathname.startsWith("/portal")) {
    return redirect("/login", request, pathname);
  }
  if (signedIn && pathname === "/login") {
    return redirect("/portal", request);
  }

  const headers = new Headers(request.headers);
  headers.set(PATHNAME_HEADER, pathname);
  return NextResponse.next({ request: { headers } });
}

function redirect(to: string, request: NextRequest, next?: string) {
  const url = request.nextUrl.clone();
  url.pathname = to;
  url.search = "";
  if (next && next !== "/portal") url.searchParams.set("next", next);
  return NextResponse.redirect(url);
}
