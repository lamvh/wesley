"use client";

import { cn } from "@/lib/utils";
import { STOCK_STORES, type StockStore } from "@/lib/stock-stores";

// Compact store picker beside the page title: Medical care | General use.
// Each option shows how many items it holds and how many are below par, so a
// store needing attention is visible before switching to it.
export function StockStoreSwitcher({
  value,
  onChange,
  counts,
}: {
  value: StockStore;
  onChange: (store: StockStore) => void;
  counts: Record<StockStore, { items: number; low: number }>;
}) {
  return (
    <div role="tablist" aria-label="Stock store" className="inline-grid grid-cols-2 gap-1 rounded-xl border border-line-soft bg-cream-2 p-1 max-sm:grid max-sm:w-full">
      {STOCK_STORES.map((s) => {
        const active = s.id === value;
        const { items, low } = counts[s.id];
        return (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={active}
            title={s.hint}
            onClick={() => onChange(s.id)}
            className={cn(
              "flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-[9px] px-4 py-[7px] text-[13.5px] font-semibold transition max-sm:px-2 max-sm:py-[9px]",
              active ? "bg-navy text-cream" : "text-ink-soft hover:bg-cream",
            )}
          >
            {s.label}
            <span className={cn("text-[12px]", active ? "text-cream/70" : "text-ink-faint")}>{items}</span>
            {low > 0 && <span className={cn("text-[12px]", active ? "text-gold" : "text-high")}>{low} low</span>}
          </button>
        );
      })}
    </div>
  );
}
