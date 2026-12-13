// The two stock stores the home runs. Every product belongs to exactly one;
// the Stock screen shows one store at a time (inventory, ledger and ordering
// all scope to it). Providers are shared across both.
export type StockStore = "general" | "medical";

export const STOCK_STORES: { id: StockStore; label: string; hint: string; defaultCategory: string }[] = [
  { id: "medical", label: "Medical care", hint: "Clinical, PPE, continence & care consumables", defaultCategory: "Clinical & PPE" },
  { id: "general", label: "General use", hint: "Kitchen, housekeeping & everyday supplies", defaultCategory: "Housekeeping" },
];

export const DEFAULT_STOCK_STORE: StockStore = "medical";

/** Narrows a raw DB/form value; anything unknown files under General use. */
export function toStockStore(v: unknown): StockStore {
  return v === "medical" ? "medical" : "general";
}

export function stockStoreLabel(store: StockStore): string {
  return STOCK_STORES.find((s) => s.id === store)?.label ?? store;
}
