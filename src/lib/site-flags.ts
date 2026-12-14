// Feature switches shared by middleware (server) and portal UI (client).
//
// MARKETING SITE: temporarily hidden. While off, every public marketing route
// (/, /our-home, /contact, ...) redirects into the portal, so the admin
// dashboard is the landing page and login is mandatory. The marketing code is
// kept intact; set NEXT_PUBLIC_MARKETING_SITE_ENABLED=true to bring it back.
// NEXT_PUBLIC_ so the value is inlined into client bundles too (rebuild needed).
export const MARKETING_SITE_ENABLED =
  process.env.NEXT_PUBLIC_MARKETING_SITE_ENABLED === "true";
