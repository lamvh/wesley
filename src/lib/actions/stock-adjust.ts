"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/db/server";
import { getCurrentUser } from "@/lib/db/current-user";
import { recordCountCorrection } from "@/lib/stock-count-correction";
import { formatStockQty } from "@/lib/stock-pack";

// Stocktake / correction: staff count what is actually on the shelf and the
// balance is set to that number. The difference goes into the ledger as an
// "Adjusted" in/out movement (see recordCountCorrection), so it shows up in
// history apart from deliveries and issues, and can be undone like any entry.

const BUILDING = "wesley";

export async function adjustStockCount(_p: { error?: string }, fd: FormData): Promise<{ error?: string }> {
  const productId = String(fd.get("productId") ?? "").trim();
  if (!productId) return { error: "Choose an item." };
  const countedRaw = String(fd.get("counted") ?? "").trim();
  const counted = Number(countedRaw);
  if (!countedRaw || !Number.isInteger(counted) || counted < 0) {
    return { error: "Enter the quantity counted - a whole number, 0 or more." };
  }

  const supabase = await createClient();
  const { data: product, error: pe } = await supabase.from("products")
    .select("unit,pack_size,small_unit").eq("id", productId).maybeSingle();
  if (pe) return { error: pe.message };
  if (!product) return { error: "This item no longer exists." };
  const pack = { unit: product.unit ?? "", packSize: product.pack_size ?? undefined, smallUnit: product.small_unit ?? undefined };

  // The difference is taken from the balance as it is NOW, not as the window
  // showed it, so stock moved meanwhile is not counted twice.
  const { data: lvl, error: le } = await supabase.from("stock_levels")
    .select("qty_now").eq("product_id", productId).eq("building_id", BUILDING).maybeSingle();
  if (le) return { error: le.message };
  const before = lvl?.qty_now ?? 0;
  if (counted === before) return { error: `The count matches what is on hand (${formatStockQty(before, pack)}) - nothing to adjust.` };

  const me = await getCurrentUser();
  const error = await recordCountCorrection(supabase, {
    productId, buildingId: BUILDING, before, counted, pack,
    reason: String(fd.get("note") ?? "").trim() || undefined,
    actorId: me?.appUser?.id ?? null,
    moveDate: String(fd.get("date") ?? "").trim() || new Date().toLocaleDateString("en-CA", { timeZone: "Pacific/Auckland" }),
  });
  if (error) return { error };
  revalidatePath("/portal/stock");
  return {};
}
