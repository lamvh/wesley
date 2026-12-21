import type { MovementDest, StockMovement } from "@/types/domain";
import { DEFAULT_ADJUST_REASONS, OPENING_STOCK_NOTE, adjustmentReason, isAdjustment } from "@/lib/stock-adjustment";

// Quick-pick values for the stock in/out window, learnt from the ledger: who
// usually collects stock, the notes and adjustment reasons staff keep typing,
// and per item the last delivery and the rooms it usually goes to. Movements
// arrive newest first, so ties go to whatever was used most recently.

/** Most-used values first, ties to the most recent; same text in any case counts once. */
export function rankByUse(values: (string | undefined)[], limit: number): string[] {
  const seen = new Map<string, { label: string; count: number; first: number }>();
  values.forEach((value, i) => {
    const label = value?.trim();
    if (!label) return;
    const key = label.toLowerCase();
    const entry = seen.get(key);
    if (entry) entry.count++;
    else seen.set(key, { label, count: 1, first: i });
  });
  return [...seen.values()]
    .sort((a, b) => b.count - a.count || a.first - b.first)
    .slice(0, limit)
    .map((e) => e.label);
}

export interface MovementSuggestions {
  receivers: string[];
  inNotes: string[];
  outNotes: string[];
  adjustReasons: string[];
}

export function buildMovementSuggestions(movements: StockMovement[]): MovementSuggestions {
  // Notes the system writes itself are not something staff type.
  const typed = movements.filter((m) => !isAdjustment(m) && m.note !== OPENING_STOCK_NOTE);
  const used = rankByUse(movements.filter(isAdjustment).map((m) => adjustmentReason(m.note)), 6);
  const fresh = DEFAULT_ADJUST_REASONS.filter((d) => !used.some((u) => u.toLowerCase() === d.toLowerCase()));
  return {
    receivers: rankByUse(movements.filter((m) => m.dir === "out").map((m) => m.receiver), 6),
    inNotes: rankByUse(typed.filter((m) => m.dir === "in").map((m) => m.note), 4),
    outNotes: rankByUse(typed.filter((m) => m.dir === "out").map((m) => m.note), 4),
    adjustReasons: [...used, ...fresh].slice(0, 6),
  };
}

/** The item's latest real delivery (adjustments excluded). */
export function lastStockIn(movements: StockMovement[], productId: string): StockMovement | undefined {
  return movements.find((m) => m.productId === productId && m.dir === "in" && !isAdjustment(m));
}

/** Where the item has been issued to most, most-used first. */
export function frequentDests(movements: StockMovement[], productId: string, limit: number): MovementDest[] {
  const dests = movements
    .filter((m) => m.productId === productId && m.dir === "out")
    .flatMap((m) => m.dests ?? [])
    .filter((d) => d.room || d.person);
  const keyOf = (d: MovementDest) => [d.home ?? "", d.room, d.person].join("::");
  const ranked = rankByUse(dests.map(keyOf), limit);
  return ranked.map((key) => dests.find((d) => keyOf(d).toLowerCase() === key.toLowerCase())!);
}

/** The provider a delivery of this item most likely comes from: the last
 *  delivery's, else the catalogue's - only while that provider still exists. */
export function usualProviderId(
  movements: StockMovement[],
  product: { id: string; prov: string } | undefined,
  providerIds: string[],
): string {
  if (!product) return "";
  const pick = lastStockIn(movements, product.id)?.providerId ?? product.prov;
  return providerIds.includes(pick) ? pick : "";
}

/** Prices worth offering for a delivery entered in `unit`: the last
 *  delivery's (same unit only) and the catalogue's (catalogue unit only). */
export function priceSuggestionsFor(
  lastIn: StockMovement | undefined,
  product: { unit: string; price: number } | undefined,
  unit: string,
): { label: string; value: string }[] {
  const out: { label: string; value: string }[] = [];
  if (lastIn?.unitPrice && lastIn.unit === unit) out.push({ label: `$${lastIn.unitPrice.toFixed(2)} last`, value: lastIn.unitPrice.toFixed(2) });
  if (product && unit === product.unit && product.price > 0 && product.price !== lastIn?.unitPrice) {
    out.push({ label: `$${product.price.toFixed(2)} list`, value: product.price.toFixed(2) });
  }
  return out;
}

/** "Room 12 · Ian Smith", with the other home named when set. */
export function destLabel(d: MovementDest): string {
  return [d.room ? `Room ${d.room}` : "", d.home ?? "", d.person].filter(Boolean).join(" · ");
}
