import { createMockClient } from "@/lib/db/mock/mock-client";

// Privileged DB client - SERVER-ONLY. Used for admin user creation and for
// resolving a login identifier before a session exists. DEMO MODE: the mock DB
// has no row-level security, so this is the same in-memory client without a
// session.
export function createAdminClient() {
  return createMockClient({ get: () => undefined, set: () => {} });
}
