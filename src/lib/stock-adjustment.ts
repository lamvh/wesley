// A corrected on-hand count is stored as an ordinary in/out movement; its note
// is what tells it apart from a real delivery or issue.
const ADJUSTMENT_PREFIX = "Count corrected:";

export function adjustmentNote(before: number, after: number): string {
  return `${ADJUSTMENT_PREFIX} ${before} → ${after}`;
}

export function isAdjustment(movement: { note?: string | null }): boolean {
  return movement.note?.startsWith(ADJUSTMENT_PREFIX) ?? false;
}
