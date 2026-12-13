// In-memory demo database. Replaces the Supabase backend while the real AWS
// database is being stood up. Every table starts EMPTY except the minimum the
// app needs to be usable: the two homes and one demo super-admin login - plus
// staff, shift templates and one week of roster (mock-seed-staff-roster.ts),
// 30 rooms + 30 residents (mock-seed-rooms-residents.ts), stock split into
// Medical care / General use stores (mock-seed-stock.ts).
//
// State lives on globalThis so it survives Next.js dev hot reloads within one
// server process. It is lost on server restart (by design: demo starts clean)
// and is not shared across serverless instances.

import { seedStaffAndRoster } from "./mock-seed-staff-roster";
import { seedRoomsAndResidents } from "./mock-seed-rooms-residents";
import { seedStock } from "./mock-seed-stock";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- rows are schemaless in the mock
export type Row = Record<string, any>;

export interface AuthUser {
  id: string;
  email: string;
  password: string;
  user_metadata?: Record<string, unknown>;
}

export interface MockDb {
  tables: Map<string, Row[]>;
  authUsers: AuthUser[];
  /** Uploaded files keyed by "bucket/path" (forms library). */
  files: Map<string, Blob | ArrayBuffer | string>;
}

/** Seeded super-admin login. Configurable via server env (.env.local);
 *  falls back to admin / demo1234 when unset. Read once, at first DB access. */
function demoLogin() {
  const env = (k: string) => process.env[k]?.trim() || undefined;
  const username = (env("ADMIN_USERNAME") ?? "admin").toLowerCase();
  return {
    username,
    email: env("ADMIN_EMAIL") ?? `${username}@demo.local`,
    password: env("ADMIN_PASSWORD") ?? "demo1234",
    name: env("ADMIN_NAME") ?? "Demo Admin",
  };
}

const DEMO_AUTH_ID = "00000000-0000-4000-8000-000000000001";
const DEMO_APP_USER_ID = "00000000-0000-4000-8000-000000000002";

function seed(): MockDb {
  const now = new Date().toISOString();
  const login = demoLogin();
  const tables = new Map<string, Row[]>();
  tables.set("buildings", [
    { id: "wesley", name: "Wesley", full_name: "Victoria at Mt Eden", suburb: "Mt Eden, Auckland", manager_name: "", color: "#2C3563", tint: "#E4E6F2" },
    { id: "lodge", name: "The Lodge", full_name: "The Lodge at Epsom", suburb: "Epsom, Auckland", manager_name: "", color: "#3d6b74", tint: "#DEEAEC" },
  ]);
  tables.set("app_users", [
    {
      id: DEMO_APP_USER_ID, auth_id: DEMO_AUTH_ID, name: login.name,
      username: login.username, email: login.email, role_id: "super_admin",
      building_id: "wesley", scope: null, status: "Active", deleted_at: null, created_at: now,
    },
  ]);
  seedStaffAndRoster(tables, now);
  seedRoomsAndResidents(tables, now);
  seedStock(tables, now, DEMO_APP_USER_ID); // after rooms: issues go to seeded residents
  return {
    tables,
    authUsers: [{ id: DEMO_AUTH_ID, email: login.email, password: login.password }],
    files: new Map(),
  };
}

// Bump when the seed changes: a running dev server keeps the old DB on
// globalThis across hot reloads, so a new key forces a fresh seed without a
// restart (and drops data created in the UI - acceptable for a demo).
const SEED_VERSION = 7;
const globalKey = `__wesleyMockDb_v${SEED_VERSION}` as const;
type GlobalWithDb = typeof globalThis & { [globalKey]?: MockDb };

export function getDb(): MockDb {
  const g = globalThis as GlobalWithDb;
  if (!g[globalKey]) g[globalKey] = seed();
  return g[globalKey]!;
}

export function getTable(name: string): Row[] {
  const db = getDb();
  let rows = db.tables.get(name);
  if (!rows) {
    rows = [];
    db.tables.set(name, rows);
  }
  return rows;
}

export function newId(): string {
  return crypto.randomUUID();
}
