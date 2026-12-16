// In-memory ports of the Postgres functions the app calls via .rpc(). Each
// mirrors its SQL in supabase/migrations/20261216000000_init.sql (comment names the original migration) so the demo
// behaves the same; the AWS backend will reimplement these server-side.
import { getTable, newId, type Row } from "./mock-store";
import type { MockResult } from "./mock-query-builder";

type Params = Record<string, unknown>;

const ok = (data: unknown = null): MockResult => ({ data, error: null });
const fail = (message: string): MockResult => ({ data: null, error: { message } });

/** Today's date in Pacific/Auckland as YYYY-MM-DD (matches the SQL). */
function aucklandToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Pacific/Auckland" }).format(new Date());
}

const displayName = (s: Row) => (s.preferred_name ? s.preferred_name : s.name);

// 0023_staff_preferred_name.sql
function todayOnDuty(): MockResult {
  const today = aucklandToday();
  const staff = getTable("staff");
  const templates = getTable("shift_templates");
  const rows = getTable("roster_shifts")
    .filter((rs) => rs.shift_date === today)
    .flatMap((rs) => {
      const s = staff.find((x) => x.id === rs.staff_id);
      if (!s) return [];
      const st = templates.find((x) => x.id === rs.shift_id);
      return [{
        building_id: st?.building_id ?? rs.building_id,
        role: st?.role || s.role,
        staff_name: displayName(s),
        shift_time: st?.time_label ?? st?.name ?? null,
      }];
    });
  rows.sort((a, b) =>
    `${a.building_id}|${a.role}|${a.shift_time}`.localeCompare(`${b.building_id}|${b.role}|${b.shift_time}`));
  return ok(rows);
}

// 0023_staff_preferred_name.sql
function todayOnCall(): MockResult {
  const today = aucklandToday();
  const staff = getTable("staff");
  return ok(getTable("roster_on_call")
    .filter((oc) => oc.on_call_date === today)
    .flatMap((oc) => {
      const s = staff.find((x) => x.id === oc.staff_id);
      return s ? [{ building_id: oc.building_id, staff_name: displayName(s) }] : [];
    }));
}

// 0025_staff_leave_balances.sql
function approveLeave(p: Params): MockResult {
  const req = getTable("leave_requests").find((r) => r.id === p.p_id);
  if (!req || req.status === "Approved") return ok();
  req.status = "Approved";
  const s = getTable("staff").find((x) => x.id === req.staff_id);
  if (s && req.type === "Annual leave") s.taken = (s.taken ?? 0) + (req.days ?? 0);
  if (s && req.type === "Sick leave") s.sick_taken = (s.sick_taken ?? 0) + (req.days ?? 0);
  return ok();
}

// 0011_rename_role.sql
function renameRole(p: Params): MockResult {
  const building = p.p_building as string;
  const from = String(p.p_old ?? "");
  const to = String(p.p_new ?? "").trim();
  if (!from || !to) return fail("Role name is required");
  if (from === to) return ok();
  const roles = getTable("staff_roles");
  const role = roles.find((r) => r.building_id === building && r.name === from);
  if (!role) return fail(`Role "${from}" no longer exists`);
  if (roles.some((r) => r.building_id === building && r.name === to)) return fail(`Role "${to}" already exists`);
  role.name = to;
  for (const s of getTable("staff").filter((x) => x.building_id === building)) {
    if (s.role === from) s.role = to;
    if (Array.isArray(s.roles)) s.roles = s.roles.map((r: string) => (r === from ? to : r));
  }
  for (const t of getTable("shift_templates").filter((x) => x.building_id === building)) {
    if (t.role === from) t.role = to;
  }
  return ok();
}

// 0002_stock_procurement.sql
function recordStockMovement(p: Params): MockResult {
  const qty = Number(p.p_qty);
  if (!qty || qty <= 0) return fail("qty must be positive");
  const levels = getTable("stock_levels");
  let lvl = levels.find((l) => l.product_id === p.p_product_id && l.building_id === p.p_building_id);
  if (!lvl) {
    lvl = { product_id: p.p_product_id, building_id: p.p_building_id, qty_now: 0 };
    levels.push(lvl);
  }
  const cur = lvl.qty_now ?? 0;
  if (p.p_direction === "out" && cur < qty) return fail(`insufficient stock: have ${cur}, need ${qty}`);
  lvl.qty_now = Math.max(0, cur + (p.p_direction === "in" ? qty : -qty));
  lvl.updated_at = new Date().toISOString();
  const now = new Date().toISOString();
  const row: Row = {
    id: newId(), building_id: p.p_building_id, product_id: p.p_product_id, direction: p.p_direction,
    qty, after_qty: lvl.qty_now, unit: p.p_unit, unit_factor: p.p_unit_factor ?? 1, provider_id: p.p_provider_id, unit_price: p.p_unit_price,
    dests: p.p_dests, receiver: p.p_receiver, note: p.p_note, actor_id: p.p_actor_id,
    move_date: p.p_move_date ?? aucklandToday(), moved_at: now, created_at: now,
  };
  getTable("stock_movements").push(row);
  return ok(row);
}

// 0002_stock_procurement.sql
function deleteStockMovement(p: Params): MockResult {
  const moves = getTable("stock_movements");
  const i = moves.findIndex((m) => m.id === p.p_id);
  if (i === -1) return ok();
  const v = moves[i];
  const lvl = getTable("stock_levels").find((l) => l.product_id === v.product_id && l.building_id === v.building_id);
  if (lvl) lvl.qty_now = Math.max(0, (lvl.qty_now ?? 0) + (v.direction === "in" ? -v.qty : v.qty));
  moves.splice(i, 1);
  return ok();
}

// 20261216100000_stock_pack_units.sql
function setProductPack(p: Params): MockResult {
  const product = getTable("products").find((x) => x.id === p.p_product_id);
  if (!product) return fail("item not found");
  const level = getTable("stock_levels").find((l) => l.product_id === product.id);
  const moves = getTable("stock_movements").filter((m) => m.product_id === product.id);
  const old = product.pack_size as number | null | undefined;
  const size = p.p_pack_size as number | null;
  const convert = (fn: (n: number) => number) => {
    if (level) level.qty_now = fn(level.qty_now);
    for (const m of moves) {
      m.qty = fn(m.qty);
      m.after_qty = fn(m.after_qty);
      m.unit_factor = fn(m.unit_factor ?? 1);
      if (m.dests) m.dests = m.dests.map((d: Row) => ({ ...d, qty: fn(d.qty) }));
    }
  };
  if (!old && size) {
    if (p.p_count_in_packs == null) return fail("say what the current count is in");
    if (p.p_count_in_packs) convert((n) => n * size);
    else for (const m of moves) m.unit = p.p_small_unit;
  } else if (old && !size) {
    if ((level?.qty_now ?? 0) % old !== 0 || moves.some((m) => (m.unit_factor ?? 1) % old !== 0 || m.after_qty % old !== 0)) {
      return fail("This item has stock counted in small units, so its pack size can be changed but not removed.");
    }
    convert((n) => n / old);
  }
  Object.assign(product, { unit: p.p_unit, pack_size: size, small_unit: p.p_small_unit });
  return ok();
}

const FUNCTIONS: Record<string, (p: Params) => MockResult> = {
  today_on_duty: todayOnDuty,
  today_on_call: todayOnCall,
  approve_leave: approveLeave,
  rename_role: renameRole,
  record_stock_movement: recordStockMovement,
  delete_stock_movement: deleteStockMovement,
  set_product_pack: setProductPack,
};

export function callRpc(name: string, params: Params = {}): MockResult {
  const fn = FUNCTIONS[name];
  return fn ? fn(params) : fail(`mock db: rpc "${name}" not implemented`);
}
