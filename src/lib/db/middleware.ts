import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/db/mock/mock-client";
import { getSupabaseConfig, SESSION_COOKIE_OPTIONS } from "@/lib/db/supabase-config";
import { MARKETING_SITE_ENABLED } from "@/lib/site-flags";

/** Request header carrying the pathname to the portal layout, which enforces
 *  screens hidden in Settings. */
export const PATHNAME_HEADER = "x-portal-pathname";

type Cookie = Parameters<NextResponse["cookies"]["set"]>;

// Refreshes the session and enforces access: unauthenticated users are pushed
// to /login (remembering where they were headed via ?next=), and signed-in
// users are bounced off /login.
export async function updateSession(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const { signedIn, refreshed, noStore } = await readSession(request);

  // Refreshed session cookies must reach the browser on EVERY response,
  // redirects included, or the person is silently signed out.
  const withSession = (response: NextResponse) => {
    refreshed.forEach((cookie) => response.cookies.set(...cookie));
    Object.entries(noStore).forEach(([k, v]) => response.headers.set(k, v));
    return response;
  };

  // Marketing site hidden: any public page (incl. "/") lands on the portal.
  if (!MARKETING_SITE_ENABLED && !pathname.startsWith("/portal") && pathname !== "/login") {
    return withSession(redirect(signedIn ? "/portal" : "/login", request));
  }
  if (!signedIn && pathname.startsWith("/portal")) {
    return withSession(redirect("/login", request, pathname));
  }
  if (signedIn && pathname === "/login") {
    return withSession(redirect("/portal", request));
  }

  // Built after readSession so the page sees the refreshed request cookies.
  const headers = new Headers(request.headers);
  headers.set(PATHNAME_HEADER, pathname);
  return withSession(NextResponse.next({ request: { headers } }));
}

async function readSession(request: NextRequest) {
  const refreshed: Cookie[] = [];
  let noStore: Record<string, string> = {};
  const config = getSupabaseConfig();

  // Demo mode: middleware cannot see the in-memory DB, so "signed in" = the
  // cookie is present; the portal layout resolves it to an account.
  if (!config) {
    return { signedIn: !!request.cookies.get(SESSION_COOKIE)?.value, refreshed, noStore };
  }

  const supabase = createServerClient(config.url, config.publishableKey, {
    cookieOptions: SESSION_COOKIE_OPTIONS,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value, options }) => {
          request.cookies.set(name, value);
          refreshed.push([name, value, options]);
        });
        noStore = headers ?? {};
      },
    },
  });

  try {
    const { data } = await supabase.auth.getUser();
    return { signedIn: !!data.user, refreshed, noStore };
  } catch {
    // Auth unreachable: fail closed (portal → login) instead of a 500.
    return { signedIn: false, refreshed, noStore };
  }
}

function redirect(to: string, request: NextRequest, next?: string) {
  const url = request.nextUrl.clone();
  url.pathname = to;
  url.search = "";
  if (next && next !== "/portal") url.searchParams.set("next", next);
  return NextResponse.redirect(url);
}
