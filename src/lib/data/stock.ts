import { createClient } from "@/lib/db/server";
import type { Provider, Product, StockMovement, Order, MovementDir } from "@/types/domain";
import { toStockStore } from "@/lib/stock-stores";
import { formatStockQty } from "@/lib/stock-pack";

const BUILDING = "wesley";

export async function getProviders(): Promise<Provider[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("providers")
    .select("id,name,category,contact_email,phone,lead_time,terms,preferred,color,tint")
    .eq("building_id", BUILDING).order("name");
  if (error) throw new Error(`Failed to load providers: ${error.message}`);
  return (data ?? []).map((r) => ({
    id: r.id, name: r.name, cat: r.category, contact: r.contact_email ?? "",
    phone: r.phone ?? "", lead: r.lead_time ?? "", terms: r.terms ?? "",
    pref: r.preferred, color: r.color ?? "#2C3563", tint: r.tint ?? "#E4E6F2",
  }));
}

export async function getProducts(): Promise<Product[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("products")
    .select("id,name,code,store,category,unit,pack_size,small_unit,price,provider_id,par,note,description,link_url,stock_levels(qty_now)")
    .eq("building_id", BUILDING).order("name");
  if (error) throw new Error(`Failed to load products: ${error.message}`);
  return (data ?? []).map((r) => {
    const lvl = Array.isArray(r.stock_levels) ? r.stock_levels[0] : r.stock_levels;
    return { id: r.id, name: r.name, store: toStockStore(r.store), cat: r.category, unit: r.unit ?? "",
      price: Number(r.price), prov: r.provider_id ?? "", par: r.par,
      qtyNow: lvl?.qty_now ?? 0,
      packSize: r.pack_size ?? undefined, smallUnit: r.small_unit ?? undefined,
      code: r.code ?? undefined, note: r.note ?? undefined, description: r.description ?? undefined, imageUrl: r.link_url ?? undefined };
  });
}

function toMovement(r: Record<string, unknown>): StockMovement {
  // Stored in the item's smallest unit; shown the way it was entered.
  const factor = (r.unit_factor as number) ?? 1;
  const unit = (r.unit as string) ?? "";
  const packSize = (r.pack_size as number) ?? undefined;
  const pack = packSize
    ? { unit: (r.item_unit as string) ?? "", packSize, smallUnit: (r.small_unit as string) ?? undefined }
    : { unit };
  return {
    id: r.id as string, productId: r.product_id as string,
    item: (r.item_name as string) ?? "", unit,
    dir: r.direction as MovementDir, qty: (r.qty as number) / factor,
    baseQty: r.qty as number, afterLabel: formatStockQty(r.after_qty as number, pack),
    providerId: (r.provider_id as string) ?? undefined,
    unitPrice: r.unit_price != null ? Number(r.unit_price) : undefined,
    dests: (r.dests as StockMovement["dests"])?.map((d) => ({ ...d, qty: d.qty / factor })),
    receiver: (r.receiver as string) ?? undefined, note: (r.note as string) ?? undefined,
    by: (r.actor_name as string) ?? "", date: r.move_date as string,
  };
}

// item name + actor name are resolved via a view-ish select join.
const MOVE_COLS =
  "id,product_id,direction,qty,after_qty,unit,unit_factor,provider_id,unit_price,dests,receiver,note,move_date,products(name,unit,pack_size,small_unit),app_users(name)";
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Supabase join row shape isn't generated; cast at this row-mapping boundary.
function normalize(r: any) {
  return { ...r, item_name: r.products?.name, item_unit: r.products?.unit,
    pack_size: r.products?.pack_size, small_unit: r.products?.small_unit, actor_name: r.app_users?.name };
}

export async function getMovements(limit = 1000): Promise<StockMovement[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("stock_movements")
    .select(MOVE_COLS).eq("building_id", BUILDING)
    .order("moved_at", { ascending: false }).limit(limit);
  if (error) throw new Error(`Failed to load movements: ${error.message}`);
  return (data ?? []).map((r) => toMovement(normalize(r)));
}

export async function getMovementsForProduct(productId: string): Promise<StockMovement[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("stock_movements")
    .select(MOVE_COLS).eq("building_id", BUILDING).eq("product_id", productId)
    .order("moved_at", { ascending: false });
  if (error) throw new Error(`Failed to load item history: ${error.message}`);
  return (data ?? []).map((r) => toMovement(normalize(r)));
}

export async function getOrders(): Promise<Order[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("orders")
    .select("id,provider_id,status,placed_at,total_excl_gst,order_lines(product_id,qty,unit_price,products(name))")
    .eq("building_id", BUILDING).order("created_at", { ascending: false });
  if (error) throw new Error(`Failed to load orders: ${error.message}`);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Supabase join row shape (order_lines/products) isn't generated; cast at this row-mapping boundary.
  return (data ?? []).map((r: any) => ({
    id: r.id, providerId: r.provider_id, status: r.status,
    placedAt: r.placed_at ?? undefined, totalExclGst: Number(r.total_excl_gst ?? 0),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- same join-row cast as above, one level down.
    lines: (r.order_lines ?? []).map((l: any) => ({
      productId: l.product_id, name: l.products?.name ?? "", qty: l.qty, unitPrice: Number(l.unit_price) })),
  }));
}

/** Units an item can be counted in, alphabetical. */
export async function getStockUnits(): Promise<string[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("stock_units").select("name");
  if (error) throw new Error(`Failed to load units: ${error.message}`);
  return (data ?? []).map((r) => r.name as string).sort((a, b) => a.localeCompare(b));
}
