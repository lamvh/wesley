"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/db/server";
import { getCurrentUser } from "@/lib/db/current-user";
import type { MovementDest } from "@/types/domain";
import { OPENING_STOCK_NOTE } from "@/lib/stock-adjustment";
import { recordCountCorrection } from "@/lib/stock-count-correction";
import { adjustStockCount } from "@/lib/actions/stock-adjust";
import { isWebUrl } from "@/lib/product-link";
import { toStockStore } from "@/lib/stock-stores";
import { formatStockQty, unitFactor } from "@/lib/stock-pack";

const BUILDING = "wesley";
export interface StockFormState { error?: string }
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const num = (fd: FormData, k: string) => { const v = str(fd, k); return v ? Number(v) : 0; };

export async function saveProduct(_p: StockFormState, fd: FormData): Promise<StockFormState> {
  const id = str(fd, "id");
  const name = str(fd, "name");
  if (!name) return { error: "Name is required." };
  // Rendered as an <img> source, so only real web addresses get in.
  const imageUrl = str(fd, "imageUrl");
  if (imageUrl && !isWebUrl(imageUrl)) return { error: "Image link must start with http:// or https://" };
  const unit = str(fd, "unit") || null;
  const packSize = num(fd, "packSize") || null;
  const smallUnit = packSize ? str(fd, "smallUnit") || null : null;
  if (packSize !== null) {
    if (!Number.isInteger(packSize) || packSize < 2) return { error: "Pack size must be a whole number, 2 or more." };
    if (!unit || !smallUnit) return { error: "Choose both units for the pack size." };
    if (unit.toLowerCase() === smallUnit.toLowerCase()) return { error: "The two units must be different." };
  }
  const pack = { unit: unit ?? "", packSize: packSize ?? undefined, smallUnit: smallUnit ?? undefined };
  // Entered as whole packs plus loose pieces; kept in the smallest unit.
  const counted = num(fd, "qty") * (packSize ?? 1) + (packSize ? num(fd, "qtyLoose") : 0);
  if (!Number.isInteger(counted) || counted < 0) return { error: "On hand must be a whole number, 0 or more." };
  const fields = { name, code: str(fd, "code") || null, store: toStockStore(str(fd, "store")), category: str(fd, "category") || "Other", unit,
    price: num(fd, "price"), provider_id: str(fd, "provider") || null, par: num(fd, "par"),
    note: str(fd, "note") || null, description: str(fd, "description") || null, link_url: imageUrl || null };
  const supabase = await createClient();
  const pid = id || `p-${Date.now()}`;
  // Turning a pack size on or off rewrites the item's balance and history, so
  // it goes through one database transaction, and the count is left to it.
  let converted = false;
  if (id) {
    const { data: current, error: ce } = await supabase.from("products").select("pack_size,small_unit").eq("id", id).maybeSingle();
    if (ce) return { error: ce.message };
    if (!current) return { error: "This item no longer exists." };
    converted = (current.pack_size == null) !== (packSize === null);
    const countIn = str(fd, "countIn");
    if (converted && packSize !== null && countIn !== "pack" && countIn !== "small") {
      return { error: `Choose whether the current count is in ${unit} or ${smallUnit}.` };
    }
    if (converted || current.pack_size !== packSize || current.small_unit !== smallUnit) {
      const { error: packError } = await supabase.rpc("set_product_pack", {
        p_product_id: id, p_unit: unit, p_pack_size: packSize, p_small_unit: smallUnit,
        p_count_in_packs: countIn ? countIn === "pack" : null,
      });
      if (packError) return { error: packError.message };
    }
  }
  const { error } = await supabase.from("products")
    .upsert({ id: pid, building_id: BUILDING, ...fields, pack_size: packSize, small_unit: smallUnit });
  if (error) {
    // products_building_code_ci: one code per item in a home.
    if (error.code === "23505" && error.message.includes("code")) return { error: "Another item already has this code." };
    return { error: error.message };
  }
  // On-hand never changes silently: a corrected count goes through the same
  // ledger as stock in/out. Untouched counts are skipped, so a form left open
  // while someone else issues stock can't put the old number back.
  if (!converted && (!id || counted !== num(fd, "qtyShown"))) {
    const { data: lvl, error: le } = await supabase.from("stock_levels")
      .select("qty_now").eq("product_id", pid).eq("building_id", BUILDING).maybeSingle();
    if (le) return { error: le.message };
    const me = await getCurrentUser();
    const correctionError = await recordCountCorrection(supabase, {
      productId: pid, buildingId: BUILDING, before: lvl?.qty_now ?? 0, counted, pack,
      note: id ? undefined : OPENING_STOCK_NOTE, actorId: me?.appUser?.id ?? null,
      moveDate: new Date().toLocaleDateString("en-CA", { timeZone: "Pacific/Auckland" }),
    });
    if (correctionError) return { error: correctionError };
  }
  revalidatePath("/portal/stock");
  return {};
}

export async function deleteProduct(fd: FormData): Promise<void> {
  const id = str(fd, "id"); if (!id) return;
  const supabase = await createClient();
  const { error } = await supabase.from("products").delete().eq("id", id);
  if (error) throw new Error(`Failed to remove product: ${error.message}`);
  revalidatePath("/portal/stock");
}

// Thin wrapper so the item-history modal can fetch one product's moves
// directly from a client component without a full page data fetch.
export async function getItemHistory(productId: string) {
  const { getMovementsForProduct } = await import("@/lib/data/stock");
  return getMovementsForProduct(productId);
}

export async function saveProvider(_p: StockFormState, fd: FormData): Promise<StockFormState> {
  const id = str(fd, "id");
  const name = str(fd, "name");
  if (!name) return { error: "Name is required." };
  const fields = { name, category: str(fd, "category") || "Other", contact_email: str(fd, "contact") || null,
    phone: str(fd, "phone") || null, lead_time: str(fd, "lead") || null, terms: str(fd, "terms") || null,
    preferred: str(fd, "preferred") === "true" };
  const supabase = await createClient();
  const provId = id || `prov-${Date.now()}`;
  const { error } = await supabase.from("providers")
    .upsert({ id: provId, building_id: BUILDING, ...fields });
  if (error) return { error: error.message };
  revalidatePath("/portal/stock");
  return {};
}

export async function deleteProvider(fd: FormData): Promise<void> {
  const id = str(fd, "id"); if (!id) return;
  const supabase = await createClient();
  const { error } = await supabase.from("providers").delete().eq("id", id);
  if (error) throw new Error(`Failed to remove provider: ${error.message}`);
  revalidatePath("/portal/stock");
}

export async function recordMovement(_p: StockFormState, fd: FormData): Promise<StockFormState> {
  const productId = str(fd, "productId");
  const dir = str(fd, "dir");
  if (!productId) return { error: "Choose an item." };
  // Same window, different job: an adjustment sets the counted balance.
  if (dir === "adjust") return adjustStockCount(_p, fd);
  if (dir !== "in" && dir !== "out") return { error: "Choose a direction." };
  const me = await getCurrentUser();
  const supabase = await createClient();
  const { data: product, error: pe } = await supabase.from("products")
    .select("unit,pack_size,small_unit").eq("id", productId).maybeSingle();
  if (pe) return { error: pe.message };
  if (!product) return { error: "This item no longer exists." };
  const pack = { unit: product.unit ?? "", packSize: product.pack_size ?? undefined, smallUnit: product.small_unit ?? undefined };
  // Matched by name, so a form opened before the units changed is refused
  // rather than having its numbers read in the wrong unit.
  const unit = str(fd, "unit");
  const factor = unitFactor(unit, pack);
  if (factor === null) return { error: "This item's units have changed. Close this window and open it again." };

  let qty = 0; let dests: unknown = null; let receiver: string | null = null;
  let providerId: string | null = null; let unitPrice: number | null = null;
  if (dir === "in") {
    qty = num(fd, "qty") * factor;
    providerId = str(fd, "provider") || null;
    unitPrice = num(fd, "price") || null;
  } else {
    const parsed = JSON.parse(str(fd, "dests") || "[]") as Partial<MovementDest>[];
    // Rebuilt field by field rather than spread: this lands in a jsonb column
    // straight from the client, so only the four known keys get through.
    const clean = parsed
      .map((d) => ({
        room: String(d.room ?? ""),
        person: String(d.person ?? ""),
        home: d.home ? String(d.home) : undefined,
        qty: (Number(d.qty) || 0) * factor,
      }))
      .filter((d) => d.qty > 0);
    qty = clean.reduce((a, d) => a + d.qty, 0);
    dests = clean; receiver = str(fd, "receiver") || null;
  }
  if (qty <= 0) return { error: "Quantity must be greater than zero." };
  if (!Number.isInteger(qty)) return { error: "Quantity must be a whole number." };

  // Block issuing more than is on hand - keeps on-hand non-negative and makes
  // delete-movement reversals exact (no phantom stock).
  if (dir === "out") {
    const { data: lvl } = await supabase
      .from("stock_levels")
      .select("qty_now")
      .eq("product_id", productId)
      .eq("building_id", BUILDING)
      .maybeSingle();
    const onHand = lvl?.qty_now ?? 0;
    if (qty > onHand) {
      return { error: `Cannot issue ${formatStockQty(qty, pack)} - only ${formatStockQty(onHand, pack)} in stock.` };
    }
  }

  const { error } = await supabase.rpc("record_stock_movement", {
    p_product_id: productId, p_building_id: BUILDING, p_direction: dir, p_qty: qty,
    p_unit: unit || null, p_unit_factor: factor, p_provider_id: providerId, p_unit_price: unitPrice,
    p_dests: dests, p_receiver: receiver, p_note: str(fd, "note") || null,
    p_actor_id: me?.appUser?.id ?? null, p_move_date: str(fd, "date") || null,
  });
  if (error) return { error: error.message };
  revalidatePath("/portal/stock");
  return {};
}

export async function deleteMovement(fd: FormData): Promise<void> {
  const id = str(fd, "id"); if (!id) return;
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_stock_movement", { p_id: id });
  if (error) throw new Error(`Failed to remove movement: ${error.message}`);
  revalidatePath("/portal/stock");
}

// cart JSON: { [productId]: qty }. Splits into one order per provider.
export async function placeOrder(fd: FormData): Promise<void> {
  const cart = JSON.parse(str(fd, "cart") || "{}") as Record<string, number>;
  const ids = Object.keys(cart).filter((id) => cart[id] > 0);
  if (ids.length === 0) return;
  const me = await getCurrentUser();
  const supabase = await createClient();
  const { data: prods, error: pe } = await supabase.from("products")
    .select("id,provider_id,price").in("id", ids);
  if (pe) throw new Error(pe.message);
  const byProv = new Map<string, { productId: string; qty: number; price: number }[]>();
  for (const p of prods ?? []) {
    const prov = p.provider_id ?? "unknown";
    if (!byProv.has(prov)) byProv.set(prov, []);
    byProv.get(prov)!.push({ productId: p.id, qty: cart[p.id], price: Number(p.price) });
  }
  for (const [prov, lines] of byProv) {
    const total = lines.reduce((a, l) => a + l.qty * l.price, 0);
    const { data: order, error: oe } = await supabase.from("orders")
      .insert({ building_id: BUILDING, provider_id: prov === "unknown" ? null : prov,
        status: "placed", placed_by: me?.appUser?.id ?? null,
        placed_at: new Date().toISOString(), total_excl_gst: total })
      .select("id").single();
    if (oe) throw new Error(oe.message);
    const { error: le } = await supabase.from("order_lines").insert(
      lines.map((l) => ({ order_id: order.id, product_id: l.productId, qty: l.qty, unit_price: l.price })));
    if (le) throw new Error(le.message);
  }
  revalidatePath("/portal/stock");
}
