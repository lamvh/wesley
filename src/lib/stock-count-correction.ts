import type { SupabaseClient } from "@supabase/supabase-js";
import { adjustmentNote } from "@/lib/stock-adjustment";
import { formatStockQty, wholeUnitFor, type PackInfo } from "@/lib/stock-pack";

// Sets an item's on-hand to a counted number by writing the difference to the
// ledger as an in/out movement noted "Count corrected: before → after". Shared
// by the item form (count edited) and the Adjust count window (stocktake), so
// both corrections read the same in the ledger and stay reversible.

export interface CountCorrection {
  productId: string;
  buildingId: string;
  before: number;
  counted: number;
  pack: PackInfo;
  /** Ready-made note, used instead of the "Count corrected" one (opening stock). */
  note?: string;
  reason?: string;
  actorId: string | null;
  moveDate: string;
}

/** Records nothing when the count already matches. Returns the error message, if any. */
export async function recordCountCorrection(supabase: SupabaseClient, c: CountCorrection): Promise<string | undefined> {
  if (c.counted === c.before) return undefined;
  const diff = Math.abs(c.counted - c.before);
  const entered = wholeUnitFor(diff, c.pack);
  const { error } = await supabase.rpc("record_stock_movement", {
    p_product_id: c.productId, p_building_id: c.buildingId, p_direction: c.counted > c.before ? "in" : "out",
    p_qty: diff, p_unit: entered.unit || null, p_unit_factor: entered.factor, p_provider_id: null, p_unit_price: null,
    p_dests: null, p_receiver: null,
    p_note: c.note ?? adjustmentNote(formatStockQty(c.before, c.pack), formatStockQty(c.counted, c.pack), c.reason),
    p_actor_id: c.actorId, p_move_date: c.moveDate,
  });
  return error?.message;
}
