import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createMockClient } from "@/lib/db/mock/mock-client";
import { getSupabaseConfig } from "@/lib/db/supabase-config";

// Privileged DB client - SERVER-ONLY. Uses the secret key, so it BYPASSES
// row-level security: callers must check the person's role first. Used for
// account management, admin settings and resolving a login identifier before a
// session exists. Without Supabase env it is the in-memory demo DB.
export function createAdminClient(): SupabaseClient {
  const config = getSupabaseConfig();
  if (config) {
    return createClient(config.url, config.secretKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return createMockClient({ get: () => undefined, set: () => {} }) as unknown as SupabaseClient;
}
