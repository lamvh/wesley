"use client";

import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { matchesSearch } from "@/lib/search-text";
import { StockSearchToolbar, searchResultsCls } from "@/components/portal/stock/stock-search-toolbar";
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
  otherStore,
  onOrderCount,
  onEdit,
  onHistory,
  onRecord,
}: {
  products: Product[];
  providers: Provider[];
  /** The store not on screen, so a search can point to items filed there. */
  otherStore: { label: string; products: Product[]; onSwitch: () => void };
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

  const matches = (p: Product) => matchesSearch(query, [p.name, p.code, p.note, p.description, providerNameFor(p)]);
  const filterLabel = [status !== "all" && STATUS_FILTERS.find((f) => f.key === status)!.label, cat !== "All" && cat].filter(Boolean).join(", ");
  const statusTest = STATUS_FILTERS.find((f) => f.key === status)!.test;
  const filtered = products.filter((p) => {
    if (cat !== "All" && p.cat !== cat) return false;
    if (!statusTest(p)) return false;
    return matches(p);
  });
  // An item filed in the other store shouldn't look like it doesn't exist.
  const foundElsewhere = query.trim() ? otherStore.products.filter(matches).length : 0;

  const groups = categories
    .map((c) => ({ cat: c, items: filtered.filter((p) => p.cat === c) }))
    .filter((g) => g.items.length > 0);

  return (
    <>
      <StockSearchToolbar onChange={setQuery} placeholder="Search items…" label="Search items">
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
        {onOrderCount > 0 && <span className="text-[12.5px] font-semibold text-navy max-sm:hidden">{onOrderCount} on order</span>}
      </StockSearchToolbar>

      <div className={searchResultsCls(query)}>
      {query.trim() && (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-[13px] text-ink-muted max-sm:mt-2">
          <span role="status">
            {filtered.length} found{filterLabel && ` in ${filterLabel}`}
          </span>
          {/* The filters are out of sight while typing on a phone. */}
          {filterLabel && (
            <button
              type="button"
              onClick={() => {
                setCatFilter("All");
                setStatus("all");
              }}
              className="cursor-pointer rounded-[9px] bg-navy-tint px-3 py-[7px] font-semibold text-navy"
            >
              Search all items
            </button>
          )}
          {foundElsewhere > 0 && (
            <button
              type="button"
              onClick={() => {
                setCatFilter("All");
                setStatus("all");
                otherStore.onSwitch();
              }}
              className="cursor-pointer rounded-[9px] bg-navy-tint px-3 py-[7px] font-semibold text-navy"
            >
              {foundElsewhere} in {otherStore.label} →
            </button>
          )}
        </div>
      )}
      <div className={cn("mt-3 flex flex-col gap-3", query.trim() && "max-sm:mt-2 max-sm:gap-2")}>
        {groups.map((g) => (
          <StockGroup
            key={g.cat}
            category={g.cat}
            products={g.items}
            searching={Boolean(query.trim())}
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
      </div>
    </>
  );
}
