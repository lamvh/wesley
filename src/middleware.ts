import { type NextRequest } from "next/server";
import { updateSession } from "@/lib/db/middleware";

export async function middleware(request: NextRequest) {
  return await updateSession(request);
}

// Run only where auth matters: the portal (guarded), the login screen (bounce
// signed-in users) and the marketing pages (redirected into the portal while
// the public site is hidden - see MARKETING_SITE_ENABLED). /today (reception
// board) and static assets are not matched.
export const config = {
  matcher: [
    "/portal/:path*",
    "/login",
    "/",
    "/careers/:path*",
    "/contact/:path*",
    "/life-here/:path*",
    "/our-home/:path*",
    "/our-rooms/:path*",
  ],
};
