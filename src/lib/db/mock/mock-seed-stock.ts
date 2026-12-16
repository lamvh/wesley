// Demo seed for Stock & supplies (Wesley), split into the two stores - Medical
// care (Clinical & PPE, Continence) and General use (Kitchen, Housekeeping):
// 4 providers, 22 products with
// on-hand levels (several below par so the reorder alerts show), a 14-day
// ledger of stock in/out that lands exactly on today's on-hand, and 2 placed
// orders. Issues go to real seeded rooms/residents (run after the rooms seed).
import { newId, type Row } from "./mock-store";
import { parsePackWording } from "@/lib/stock-pack";

const B = "wesley";

// [id, name, category, email, phone, lead time, terms, preferred, color, tint]
const PROVIDERS: [string, string, string, string, string, string, string, boolean, string, string][] = [
  ["medsupply", "MedSupply NZ", "Clinical & PPE", "orders@medsupply.co.nz", "09 555 0110", "2–3 days", "20th of month", true, "#2C3563", "#E4E6F2"],
  ["carewell", "CareWell Continence", "Continence", "sales@carewell.co.nz", "09 555 0244", "3–4 days", "Net 30", true, "#3d6b74", "#DEEAEC"],
  ["freshfields", "Fresh Fields Foods", "Kitchen & Nutrition", "wholesale@freshfields.nz", "09 555 0388", "Next day", "Net 14", false, "#3F5137", "#E5EBDD"],
  ["cleanco", "CleanCo Hygiene", "Housekeeping", "orders@cleanco.co.nz", "09 555 0455", "2–3 days", "Net 30", false, "#8A6516", "#F3E8CE"],
];

// [id, name, category, unit, price, provider, par, on hand today]
const PRODUCTS: [string, string, string, string, number, string, number, number][] = [
  ["p1", "Nitrile gloves (M)", "Clinical & PPE", "box of 100", 12.5, "medsupply", 20, 4],
  ["p2", "Surgical masks", "Clinical & PPE", "box of 50", 9.0, "medsupply", 30, 26],
  ["p3", "Wound dressings", "Clinical & PPE", "pack of 10", 18.0, "medsupply", 40, 48],
  ["p4", "Hand sanitiser 500ml", "Clinical & PPE", "each", 6.5, "medsupply", 24, 9],
  ["p13", "Nitrile gloves (L)", "Clinical & PPE", "box of 100", 12.5, "medsupply", 15, 17],
  ["p14", "Disposable aprons", "Clinical & PPE", "roll of 100", 14.0, "medsupply", 10, 6],
  ["p15", "Blood glucose strips", "Clinical & PPE", "box of 50", 32.0, "medsupply", 8, 11],
  ["p5", "Briefs - large", "Continence", "pack of 20", 22.0, "carewell", 30, 12],
  ["p6", "Bed pads", "Continence", "pack of 25", 15.0, "carewell", 50, 55],
  ["p7", "Wipes", "Continence", "pack of 80", 4.5, "carewell", 30, 34],
  ["p16", "Briefs - medium", "Continence", "pack of 20", 21.0, "carewell", 25, 27],
  ["p17", "Barrier cream", "Continence", "tube", 7.5, "carewell", 20, 8],
  ["p8", "Thickener", "Kitchen & Nutrition", "tin", 11.0, "freshfields", 20, 7],
  ["p9", "Supplement drinks", "Kitchen & Nutrition", "carton", 28.0, "freshfields", 50, 62],
  ["p10", "Tea & coffee", "Kitchen & Nutrition", "box", 8.0, "freshfields", 24, 28],
  ["p18", "Long-life milk", "Kitchen & Nutrition", "carton of 12", 19.0, "freshfields", 10, 13],
  ["p19", "Puree moulds", "Kitchen & Nutrition", "pack of 24", 16.0, "freshfields", 6, 2],
  ["p11", "Surface spray 750ml", "Housekeeping", "each", 5.0, "cleanco", 24, 10],
  ["p12", "Laundry powder 10kg", "Housekeeping", "sack", 34.0, "cleanco", 8, 3],
  ["p20", "Toilet paper", "Housekeeping", "bale of 48", 29.0, "cleanco", 12, 15],
  ["p21", "Rubbish bags", "Housekeeping", "roll of 50", 6.0, "cleanco", 20, 22],
  ["p22", "Linen bags", "Housekeeping", "pack of 10", 9.5, "cleanco", 10, 4],
];

// "box of 100" becomes 1 box = 100 pcs, so the demo receives by the box and
// issues by the piece. p20 keeps the old wording to show the form's suggestion.
const packOf = (id: string, unit: string) => (id === "p20" ? null : parsePackWording(unit, []));
/** On hand in the smallest unit; packed items have one opened pack. */
const baseOnHand = (id: string, unit: string, qty: number) => {
  const pack = packOf(id, unit);
  return pack ? qty * pack.packSize + Math.floor(pack.packSize / 3) : qty;
};

const MEDICAL_CATEGORIES = new Set(["Clinical & PPE", "Continence"]);

const RECEIVERS = ["Aroha Ngata", "Tomasi Fifita", "Hong Le", "Mere Solomon", "Candy Tian"];

/** YYYY-MM-DD `daysAgo` days before today (Pacific/Auckland). */
function aucklandDate(daysAgo: number): string {
  const d = new Date(Date.now() - daysAgo * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Pacific/Auckland" }).format(d);
}

export function seedStock(tables: Map<string, Row[]>, now: string, actorId: string): void {
  tables.set("providers", PROVIDERS.map(([id, name, category, contact_email, phone, lead_time, terms, preferred, color, tint]) => ({
    id, building_id: B, name, category, contact_email, phone, lead_time, terms, preferred, color, tint,
  })));
  tables.set("products", PRODUCTS.map(([id, name, category, unit, price, provider_id, par]) => ({
    id, building_id: B, name, store: MEDICAL_CATEGORIES.has(category) ? "medical" : "general",
    category, unit: packOf(id, unit)?.unit ?? unit, price, provider_id, par,
    pack_size: packOf(id, unit)?.packSize ?? null, small_unit: packOf(id, unit)?.smallUnit ?? null,
  })));
  tables.set("stock_units", [...new Set(["pcs", ...PRODUCTS.map(([id, , , unit]) => packOf(id, unit)?.unit ?? unit)])].map((name) => ({ name, created_at: now })));
  tables.set("stock_levels", PRODUCTS.map(([product_id, , , unit, , , , qty]) => ({
    product_id, building_id: B, qty_now: baseOnHand(product_id, unit, qty), updated_at: now,
  })));

  // Issue destinations: Wesley rooms with their seeded occupant.
  const dests = (tables.get("residents") ?? [])
    .filter((r) => r.building_id === B)
    .map((r) => ({ room: r.room as string, person: r.name as string }));

  // Per product: one delivery ~12 days ago, then a few issues. The opening
  // balance is solved backwards so the ledger ends exactly on today's on-hand.
  const movements: Row[] = [];
  PRODUCTS.forEach(([id, , , unit, price, provider_id, par, qty], i) => {
    const pack = packOf(id, unit);
    const size = pack?.packSize ?? 1;
    const qtyNow = baseOnHand(id, unit, qty);
    const issues = [11, 8, 5, 3, 1].filter((_, k) => (i + k) % 2 === 0 || k === 4)
      .map((daysAgo, k) => ({ daysAgo, qty: 1 + ((i + k) % 3) }));
    const issuedTotal = issues.reduce((a, x) => a + x.qty, 0);
    // Capped so the opening balance never goes below zero.
    const delivered = Math.min(Math.max(Math.round(par * 0.6), 4), Math.floor((qtyNow + issuedTotal) / size)) * size;
    let onHand = qtyNow + issuedTotal - delivered;
    const events = [{ daysAgo: 12, dir: "in" as const, qty: delivered }, ...issues.map((x) => ({ ...x, dir: "out" as const }))];
    events.forEach((e, k) => {
      onHand += e.dir === "in" ? e.qty : -e.qty;
      const date = aucklandDate(e.daysAgo);
      const dest = dests.length ? dests[(i * 3 + k) % dests.length] : null;
      movements.push({
        id: newId(), building_id: B, product_id: id, direction: e.dir, qty: e.qty, after_qty: onHand,
        unit: pack ? (e.dir === "in" ? pack.unit : pack.smallUnit) : unit, unit_factor: e.dir === "in" ? size : 1,
        provider_id: e.dir === "in" ? provider_id : null, unit_price: e.dir === "in" ? price : null,
        dests: e.dir === "out" && dest ? [{ ...dest, qty: e.qty }] : null,
        receiver: e.dir === "out" ? RECEIVERS[(i + k) % RECEIVERS.length] : null,
        note: e.dir === "in" ? "Weekly delivery" : null, actor_id: actorId, move_date: date,
        // Spread within the day so the log orders deterministically.
        moved_at: `${date}T${String(8 + k).padStart(2, "0")}:${String((i * 7) % 60).padStart(2, "0")}:00+13:00`,
        created_at: now,
      });
    });
    // Seeded balance must match the stock level (guards future edits here).
    if (onHand !== qtyNow) throw new Error(`stock seed: ${id} ledger ends at ${onHand}, expected ${qtyNow}`);
  });
  tables.set("stock_movements", movements);

  // Two orders already placed for the low items, awaiting delivery.
  const orderPlan: [string, [string, number][]][] = [
    ["medsupply", [["p1", 20], ["p4", 15], ["p14", 5]]],
    ["cleanco", [["p12", 6], ["p22", 6]]],
  ];
  const orders: Row[] = [];
  const lines: Row[] = [];
  orderPlan.forEach(([provider_id, items], k) => {
    const order_id = newId();
    const priced = items.map(([pid, qty]) => ({ pid, qty, price: PRODUCTS.find((p) => p[0] === pid)![4] }));
    orders.push({
      id: order_id, building_id: B, provider_id, status: "placed", placed_by: actorId,
      placed_at: `${aucklandDate(k + 1)}T10:00:00+13:00`,
      total_excl_gst: priced.reduce((a, l) => a + l.qty * l.price, 0),
      created_at: `${aucklandDate(k + 1)}T10:00:00+13:00`,
    });
    for (const l of priced) lines.push({ order_id, product_id: l.pid, qty: l.qty, unit_price: l.price });
  });
  tables.set("orders", orders);
  tables.set("order_lines", lines);
}
