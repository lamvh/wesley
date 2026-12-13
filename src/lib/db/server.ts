import { cookies } from "next/headers";
import { createMockClient, SESSION_COOKIE } from "@/lib/db/mock/mock-client";

// Server-side DB client (Server Components, Route Handlers, Server Actions).
// DEMO MODE: backed by the in-memory mock DB (src/lib/db/mock) - Supabase is no
// longer connected and the AWS database isn't wired yet. The session travels
// in an httpOnly cookie. Cookie writes throw inside Server Components; that's
// expected and ignored (only actions sign in/out).
export async function createClient() {
  const cookieStore = await cookies();
  return createMockClient({
    get: () => cookieStore.get(SESSION_COOKIE)?.value,
    set: (value) => {
      try {
        if (value === null) cookieStore.delete(SESSION_COOKIE);
        else cookieStore.set(SESSION_COOKIE, value, { httpOnly: true, sameSite: "lax", path: "/" });
      } catch {
        // Called from a Server Component - read-only cookies.
      }
    },
  });
}
