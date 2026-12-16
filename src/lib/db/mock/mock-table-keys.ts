// Key metadata the in-memory DB needs to mimic Postgres constraints that the
// app relies on: upsert targets (primary keys) and unique violations (23505).
// Mirrors supabase/migrations/20261216000000_init.sql - keep in sync only for tables the app writes.

/** Primary key columns; tables not listed use "id". */
export const PRIMARY_KEYS: Record<string, string[]> = {
  stock_units: ["name"],
  stock_levels: ["product_id", "building_id"],
  order_lines: ["order_id", "product_id"],
  role_permissions: ["role_id", "module", "action"],
  staff_roles: ["building_id", "name"],
  role_groups: ["building_id", "id"],
  rooms: ["building_id", "num"],
  screen_visibility: ["href"],
};

/** Extra unique constraints (each entry = one composite key). */
export const UNIQUE_KEYS: Record<string, string[][]> = {
  app_users: [["username"], ["email"], ["auth_id"]],
  roster_shifts: [["staff_id", "shift_date", "shift_id"]],
  roster_on_call: [["building_id", "on_call_date"]],
  residents: [["building_id", "slug"], ["nhi"]],
};

/** Embed FK overrides where the column isn't "<singular table>_id". */
export const EMBED_FK: Record<string, Record<string, string>> = {
  stock_movements: { app_users: "actor_id" },
  orders: { app_users: "placed_by" },
};

export function primaryKey(table: string): string[] {
  return PRIMARY_KEYS[table] ?? ["id"];
}

/** Tables whose PK is a single generated "id" column. */
export function usesGeneratedId(table: string): boolean {
  return !PRIMARY_KEYS[table];
}
