/**
 * Receives USL Medical packing slip USL6050827 / shipment SS6213842 (17 Dec
 * 2026, signed "Đã nhận đủ hàng 21/12/26") into the Wesley medical store.
 *
 * - Matched items are renamed to the slip's description and get the USL
 *   Item No. as `code`; new items are created as `usl-<code>`.
 * - Every received line is one stock-in movement from provider USL, noted with
 *   the slip numbers. Cosmopor E 5x7.2 (1432A) was already received on 17 Dec
 *   from this slip, so it only gets its name and code.
 * - Grip Lok: 12 in, then 1 out (the "-1" written beside it on the slip).
 * - Sol-M 60ml (med-017, counted in pcs) gets "1 box = 30 pcs" first, so the
 *   2 boxes add 60 pcs.
 *
 * Safe to re-run: a movement is skipped when the item already has one for this
 * slip in that direction, and `code` is skipped (with a warning) until
 * supabase/migrations/20261221000000_product_code.sql is applied - run again
 * afterwards to fill the codes.
 *
 * Dry run by default. Write: npx tsx scripts/db/import-usl-packing-slip-ss6213842.mts --apply
 * Before writing it saves products, stock_levels and the ledger to plans/reports/.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const APPLY = process.argv.includes("--apply");
const BUILDING = "wesley";
const PROVIDER = "prov-1797403281962"; // USL
const SLIP = "SS6213842";
const NOTE = `USL packing slip USL6050827 / ${SLIP}`;
const MOVE_DATE = "2026-12-21";

const env = (k: string) => {
  const line = readFileSync(".env.local", "utf8").split("\n").find((l) => l.trim().startsWith(`${k}=`));
  return line?.slice(line.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "");
};
const db = createClient(env("SUPABASE_URL")!, env("SUPABASE_SECRET_KEY")!, { auth: { persistSession: false } });

interface Line {
  code: string;
  name: string;
  /** Existing product to rename; omitted = create `usl-<code>`. */
  match?: string;
  /** Amount received in `unit`; 0 = nothing to receive (already recorded). */
  qty: number;
  unit: string;
  /** New items only. */
  category?: string;
  pack?: { size: number; small: string };
  /** Issued straight away (written on the slip). */
  out?: { qty: number; note: string };
}

const LINES: Line[] = [
  { code: "10155", name: "Grip Lok Large Non-Sterile", qty: 12, unit: "pcs", category: "Continence",
    out: { qty: 1, note: `Đã dùng 1 (ghi tay "-1" trên ${SLIP})` } },
  { code: "14744", name: "USL Catheter Pack #1", match: "med-027", qty: 2, unit: "box" },
  { code: "P180010", name: "Sol-M Syringe 10ml Luer Lock", qty: 4, unit: "box", category: "Clinical & PPE", pack: { size: 100, small: "pcs" } },
  { code: "1745", name: "Opsite Flexifix 10cm x 10m", qty: 1, unit: "roll", category: "Clinical & PPE" },
  { code: "8865A", name: "Bag Drain 2L T Tap 90cm Tube Sterile", match: "med-025", qty: 6, unit: "pcs" },
  { code: "8814", name: "Bard Uriplan Leg Bag 500ml Long Tube 30cm Sterile", match: "med-038", qty: 6, unit: "bag" },
  { code: "2969", name: "Catheter Foley Biocath 14fg 10cc 226514", qty: 2, unit: "pcs", category: "Continence" },
  { code: "16410", name: "Sodium Chloride 0.9% Irrigation Carepour 250ml", qty: 2, unit: "bottle", category: "Clinical & PPE" },
  { code: "180060CT", name: "Sol-M Syringe Catheter Tip 60ml", match: "med-017", qty: 2, unit: "box", pack: { size: 30, small: "pcs" } },
  { code: "27210", name: "USL-Grip Size E 8.75cm x 10m Latex Free", qty: 1, unit: "roll", category: "Clinical & PPE" },
  { code: "14759", name: "Microdacyn Wound Care 120ml", qty: 2, unit: "bottle", category: "Clinical & PPE" },
  { code: "16411", name: "Sodium Chloride 0.9% Irrigation Carepour 500ml", match: "med-022", qty: 2, unit: "bottle" },
  { code: "1435", name: "Cosmopor E Island Dressing 8x10cm (25)", qty: 1, unit: "box", category: "Clinical & PPE" },
  { code: "1432A", name: "Cosmopor E Island Dressing 5x7.2cm (50)", match: "med-014", qty: 0, unit: "box" },
  { code: "6651", name: "Opsite Post-Op 6.5x5cm (100)", qty: 1, unit: "box", category: "Clinical & PPE" },
];

async function must<T>(p: PromiseLike<{ data: T; error: { message: string } | null }>, what: string): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(`${what}: ${error.message}`);
  return data;
}

const hasCode = !(await db.from("products").select("code").limit(1)).error;
if (!hasCode) console.warn("! products.code missing - apply 20261221000000_product_code.sql, then re-run to fill codes.");

if (APPLY) {
  const backup = {
    takenAt: new Date().toISOString(),
    products: await must(db.from("products").select("*").eq("building_id", BUILDING), "backup products"),
    stock_levels: await must(db.from("stock_levels").select("*").eq("building_id", BUILDING), "backup levels"),
    stock_movements: await must(db.from("stock_movements").select("*").eq("building_id", BUILDING), "backup movements"),
  };
  const file = `plans/reports/backup-261221-stock-before-usl-${SLIP}.json`;
  mkdirSync("plans/reports", { recursive: true });
  writeFileSync(file, JSON.stringify(backup, null, 1));
  console.log(`backup → ${file}`);
}

for (const l of LINES) {
  const id = l.match ?? `usl-${l.code.toLowerCase()}`;
  const current = await must(db.from("products").select("id,name,unit,pack_size,small_unit").eq("id", id).maybeSingle(), id);
  if (l.match && !current) throw new Error(`${id} not found - catalogue changed, check the match`);
  const code = hasCode ? { code: l.code } : {};
  const steps: string[] = [];

  if (!current) {
    steps.push(`create "${l.name}" (${l.unit}${l.pack ? `, 1 ${l.unit} = ${l.pack.size} ${l.pack.small}` : ""})`);
    if (APPLY) {
      await must(db.from("products").insert({
        id, building_id: BUILDING, name: l.name, store: "medical", category: l.category ?? "Clinical & PPE",
        unit: l.unit, price: 0, provider_id: PROVIDER, par: 0, ...code,
        pack_size: l.pack?.size ?? null, small_unit: l.pack?.small ?? null,
      }), `create ${id}`);
    }
  } else {
    steps.push(current.name === l.name ? "name unchanged" : `rename "${current.name}" → "${l.name}"`);
    if (APPLY) await must(db.from("products").update({ name: l.name, provider_id: PROVIDER, ...code }).eq("id", id), `update ${id}`);
    if (l.pack && current.pack_size == null) {
      steps.push(`set 1 ${l.unit} = ${l.pack.size} ${l.pack.small} (current count is ${l.pack.small})`);
      if (APPLY) {
        await must(db.rpc("set_product_pack", {
          p_product_id: id, p_unit: l.unit, p_pack_size: l.pack.size, p_small_unit: l.pack.small, p_count_in_packs: false,
        }), `pack ${id}`);
      }
    }
  }

  const factor = l.pack?.size ?? 1;
  const moves: { dir: "in" | "out"; qty: number; unit: string; factor: number; note: string; provider: string | null }[] = [];
  if (l.qty > 0) moves.push({ dir: "in", qty: l.qty * factor, unit: l.unit, factor, note: NOTE, provider: PROVIDER });
  if (l.out) moves.push({ dir: "out", qty: l.out.qty, unit: l.unit, factor: 1, note: l.out.note, provider: null });
  for (const m of moves) {
    const done = current
      ? await must(db.from("stock_movements").select("id").eq("product_id", id).eq("direction", m.dir).like("note", `%${SLIP}%`), "check")
      : [];
    if (done.length > 0) { steps.push(`${m.dir} already recorded`); continue; }
    steps.push(`${m.dir === "in" ? "+" : "−"}${m.qty / m.factor} ${m.unit}`);
    if (APPLY) {
      await must(db.rpc("record_stock_movement", {
        p_product_id: id, p_building_id: BUILDING, p_direction: m.dir, p_qty: m.qty, p_unit: m.unit,
        p_unit_factor: m.factor, p_provider_id: m.provider, p_unit_price: null, p_dests: null, p_receiver: null,
        p_note: m.note, p_actor_id: null, p_move_date: MOVE_DATE,
      }), `${m.dir} ${id}`);
    }
  }
  console.log(`${l.code.padEnd(9)} ${id.padEnd(14)} ${steps.join("; ")}`);
}
console.log(APPLY ? "\napplied." : "\ndry run - nothing written. Add --apply to write.");
