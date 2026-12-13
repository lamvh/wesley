"use client";

import { cn } from "@/lib/utils";
import { STOCK_STORES, type StockStore } from "@/lib/stock-stores";

// Store picker at the top of Stock & supplies: Medical care | General use.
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
    <div role="tablist" aria-label="Stock store" className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
      {STOCK_STORES.map((s) => {
        const active = s.id === value;
        const { items, low } = counts[s.id];
        return (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(s.id)}
            className={cn(
              "flex items-center justify-between rounded-[16px] border px-5 py-4 text-left transition",
              active ? "border-navy bg-navy text-cream" : "border-line-soft bg-cream-2 text-ink hover:border-navy/40",
            )}
          >
            <span>
              <span className="block font-serif text-[20px] font-semibold leading-tight">Kho {s.label}</span>
              <span className={cn("mt-1 block text-[12.5px]", active ? "text-cream/70" : "text-ink-muted")}>{s.hint}</span>
            </span>
            <span className="ml-4 shrink-0 text-right">
              <span className="block text-[22px] font-semibold leading-none">{items}</span>
              <span className={cn("mt-1 block text-[12px] font-semibold", low ? (active ? "text-gold" : "text-high") : active ? "text-cream/60" : "text-ink-faint")}>
                {low ? `${low} below par` : "all stocked"}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
