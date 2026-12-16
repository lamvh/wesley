"use client";

import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { Icon } from "@/components/shared/icons";
import { StockGroup } from "@/components/portal/stock/stock-group";
import { onHandInPacks } from "@/lib/stock-pack";
import type { MovementDir, Product, Provider } from "@/types/domain";

// Editable inventory tab: one toolbar (search, category, status filters that
// double as the counts) and the catalog grouped into per-category cards.
// Filtering/search state is local; all actions bubble up so StockView can own
// the shared modals.

type StatusFilter = "all" | "low" | "reorder" | "out";

const STATUS_FILTERS: { key: StatusFilter; label: string; hint: string; tone: string; test: (p: Product) => boolean }[] = [
  { key: "all", label: "All", hint: "Every item", tone: "text-ink-soft", test: () => true },
  { key: "low", label: "Low", hint: "Below par level", tone: "text-amber", test: (p) => onHandInPacks(p) < p.par },
  { key: "reorder", label: "Reorder", hint: "Under half of par", tone: "text-terracotta", test: (p) => onHandInPacks(p) < p.par * 0.5 },
  { key: "out", label: "Out", hint: "Nothing on hand", tone: "text-rust", test: (p) => p.qtyNow <= 0 },
];

export function InventoryTab({
  products,
  providers,
  onOrderCount,
  onEdit,
  onHistory,
  onRecord,
}: {
  products: Product[];
  providers: Provider[];
  onOrderCount: number;
  onEdit: (product: Product) => void;
  onHistory: (id: string) => void;
  onRecord: (product: Product, dir: MovementDir) => void;
}) {
  const [query, setQuery] = useState("");
  const [catFilter, setCatFilter] = useState("All");
  const [status, setStatus] = useState<StatusFilter>("all");

  const providerNameFor = useMemo(() => {
    const byId = new Map(providers.map((p) => [p.id, p.name] as const));
    return (product: Product) => byId.get(product.prov) ?? "No provider";
  }, [providers]);

  // Categories present in the catalog, in first-seen order.
  const categories = useMemo(() => [...new Set(products.map((p) => p.cat))], [products]);
  // A category picked in one store may not exist in the other.
  const cat = categories.includes(catFilter) ? catFilter : "All";

  const q = query.trim().toLowerCase();
  const statusTest = STATUS_FILTERS.find((f) => f.key === status)!.test;
  const filtered = products.filter((p) => {
    if (cat !== "All" && p.cat !== cat) return false;
    if (!statusTest(p)) return false;
    if (!q) return true;
    return [p.name, p.note, p.description, providerNameFor(p)].some((t) => t?.toLowerCase().includes(q));
  });

  const groups = categories
    .map((c) => ({ cat: c, items: filtered.filter((p) => p.cat === c) }))
    .filter((g) => g.items.length > 0);

  return (
    <>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <div className="flex min-w-[200px] flex-1 items-center gap-2 rounded-[11px] border border-line-soft bg-cream-2 px-3 py-2 transition-colors focus-within:border-navy max-sm:min-w-0">
          <Icon name="search" size={16} className="shrink-0 text-ink-faint" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search items, notes or providers…"
            aria-label="Search items"
            className="min-w-0 flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-ink-faint max-sm:text-[16px]"
          />
        </div>
        <select
          value={cat}
          onChange={(e) => setCatFilter(e.target.value)}
          aria-label="Category"
          className="cursor-pointer rounded-[11px] border border-line-soft bg-cream-2 px-3 py-[9px] text-[13.5px] font-semibold text-ink-soft outline-none focus:border-navy max-sm:w-[124px]"
        >
          <option value="All">All categories</option>
          {categories.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <div className="flex gap-1 rounded-[11px] border border-line-soft bg-cream-2 p-1 max-sm:w-full">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              title={f.hint}
              aria-pressed={status === f.key}
              onClick={() => setStatus(f.key)}
              className={cn(
                "cursor-pointer whitespace-nowrap rounded-[8px] px-3 py-[5px] text-[13px] font-semibold transition-colors max-sm:flex-1 max-sm:px-1 max-sm:py-2",
                status === f.key ? "bg-navy text-cream" : "text-ink-soft hover:bg-cream",
              )}
            >
              {f.label}{" "}
              <span className={status === f.key ? "text-cream/80" : f.tone}>{products.filter(f.test).length}</span>
            </button>
          ))}
        </div>
        {onOrderCount > 0 && <span className="text-[12.5px] font-semibold text-navy">{onOrderCount} on order</span>}
      </div>

      <div className="mt-3 flex flex-col gap-3">
        {groups.map((g) => (
          <StockGroup
            key={g.cat}
            category={g.cat}
            products={g.items}
            providerNameFor={providerNameFor}
            onHistory={(product) => onHistory(product.id)}
            onRecord={onRecord}
            onEdit={onEdit}
          />
        ))}
      </div>

      {filtered.length === 0 && (
        <div className="mt-3 rounded-2xl border border-line bg-cream-2 px-5 py-10 text-center text-[14px] text-ink-faint">
          {products.length === 0 ? "No items in this store yet." : "No items match these filters."}
        </div>
      )}
    </>
  );
}
