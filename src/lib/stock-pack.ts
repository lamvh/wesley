// Items can be received in one unit and issued in a smaller one (1 bag = 16
// pcs). On-hand and ledger quantities are always whole numbers of the SMALLEST
// unit; par, price and orders stay per pack. Items without a pack size have a
// single unit and every helper here leaves their numbers as they are.

export interface PackInfo {
  unit: string;
  /** Small units in one `unit`. Set together with smallUnit, or not at all. */
  packSize?: number;
  smallUnit?: string;
}

const withUnit = (qty: number, unit: string) => (unit ? `${qty} ${unit}` : String(qty));

/** 77 → "4 bag + 13 pcs"; whole packs and loose pieces drop the empty half. */
export function formatStockQty(qty: number, pack: PackInfo): string {
  if (!pack.packSize || !pack.smallUnit) return withUnit(qty, pack.unit);
  const packs = Math.floor(qty / pack.packSize);
  const loose = qty % pack.packSize;
  if (loose === 0) return withUnit(packs, pack.unit);
  const looseLabel = withUnit(loose, pack.smallUnit);
  return packs > 0 ? `${withUnit(packs, pack.unit)} + ${looseLabel}` : looseLabel;
}

/** On-hand measured in packs, the unit par and orders use. May be fractional. */
export function onHandInPacks(product: { qtyNow: number; packSize?: number }): number {
  return product.qtyNow / (product.packSize ?? 1);
}

/** The unit a quantity reads best in: packs when it is a whole number of them. */
export function wholeUnitFor(qty: number, pack: PackInfo): { unit: string; factor: number } {
  if (!pack.packSize || !pack.smallUnit) return { unit: pack.unit, factor: 1 };
  return qty % pack.packSize === 0 ? { unit: pack.unit, factor: pack.packSize } : { unit: pack.smallUnit, factor: 1 };
}

/** Small units per `unit` for this item, or null if the item has no such unit. */
export function unitFactor(unit: string, pack: PackInfo): number | null {
  if (unit === pack.unit) return pack.packSize ?? 1;
  return pack.packSize && unit === pack.smallUnit ? 1 : null;
}

/** Reads pack sizes out of older unit wording: "bag of 16", "carton of 10 packs". */
export function parsePackWording(wording: string, units: string[]): Required<PackInfo> | null {
  const m = wording.trim().match(/^(.+?) of (\d+)(?:\s+(.+))?$/i);
  if (!m || Number(m[2]) < 2) return null;
  const known = (name: string) => units.find((u) => u.toLowerCase() === name.toLowerCase());
  const plural = m[3]?.trim();
  const smallUnit = plural
    ? [plural, plural.replace(/s$/i, ""), plural.replace(/es$/i, "")].map(known).find(Boolean) ?? plural.replace(/s$/i, "")
    : "pcs";
  const unit = known(m[1]) ?? m[1];
  return unit.toLowerCase() === smallUnit.toLowerCase() ? null : { unit, packSize: Number(m[2]), smallUnit };
}
