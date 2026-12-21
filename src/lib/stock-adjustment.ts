// A corrected on-hand count is stored as an ordinary in/out movement; its note
// is what tells it apart from a real delivery or issue. The optional reason
// (stocktake, damaged…) follows the counts after a separator, so the ledger
// reads "Count corrected: 12 box → 10 box · Damaged".
const ADJUSTMENT_PREFIX = "Count corrected:";
const REASON_SEPARATOR = " · ";

/** Note on the movement that sets a brand-new item's first balance. */
export const OPENING_STOCK_NOTE = "Opening stock";

/** Offered before the home has any adjustment history of its own. */
export const DEFAULT_ADJUST_REASONS = ["Stocktake", "Damaged", "Expired", "Lost / missing"];

export function adjustmentNote(before: string, after: string, reason?: string): string {
  const base = `${ADJUSTMENT_PREFIX} ${before} → ${after}`;
  return reason ? `${base}${REASON_SEPARATOR}${reason}` : base;
}

export function isAdjustment(movement: { note?: string | null }): boolean {
  return movement.note?.startsWith(ADJUSTMENT_PREFIX) ?? false;
}

/** The reason typed with an adjustment, or undefined when none was given. */
export function adjustmentReason(note: string | undefined): string | undefined {
  if (!note?.startsWith(ADJUSTMENT_PREFIX)) return undefined;
  const at = note.indexOf(REASON_SEPARATOR);
  return at < 0 ? undefined : note.slice(at + REASON_SEPARATOR.length).trim() || undefined;
}
