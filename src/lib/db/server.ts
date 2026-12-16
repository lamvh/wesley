import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { createMockClient, SESSION_COOKIE } from "@/lib/db/mock/mock-client";
import { getSupabaseConfig, SESSION_COOKIE_OPTIONS } from "@/lib/db/supabase-config";

// Server-side DB client (Server Components, Route Handlers, Server Actions),
// acting as the signed-in person: row-level security applies. Without Supabase
// env it is the in-memory demo DB (src/lib/db/mock). Cookie writes throw inside
// Server Components; that's expected and ignored - middleware refreshes the
// session on every portal request.
export async function createClient(): Promise<SupabaseClient> {
  const cookieStore = await cookies();
  const config = getSupabaseConfig();

  if (config) {
    return createServerClient(config.url, config.publishableKey, {
      cookieOptions: SESSION_COOKIE_OPTIONS,
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // Called from a Server Component - read-only cookies.
          }
        },
      },
    });
  }

  const mock = createMockClient({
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
  // The mock implements the subset of supabase-js the app uses.
  return mock as unknown as SupabaseClient;
}
