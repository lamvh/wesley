"use client";

import { useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { matchesSearch } from "@/lib/search-text";
import { PhoneActionBar } from "@/components/portal/stock/phone-action-bar";
import { StockSearchToolbar, searchResultsCls } from "@/components/portal/stock/stock-search-toolbar";
import { QtyStepper } from "@/components/portal/stock/qty-stepper";

// Order tab: searchable catalog rows with steppers (left) and a sticky
// order-draft sidebar (right) that groups the cart into per-provider POs.

export interface OrderRow {
  id: string;
  name: string;
  unit: string;
  provName: string;
  priceLabel: string;
  stockLabel: string;
  stockColor: string;
  qty: number;
}

export interface OrderCategory {
  cat: string;
  items: OrderRow[];
}

export interface CartLine {
  id: string;
  qty: number;
  name: string;
  lineLabel: string;
}

export interface CartGroup {
  prov: string;
  provName: string;
  subtotalLabel: string;
  lines: CartLine[];
}

export function OrderTab({
  orderCats,
  cartGroups,
  cartCount,
  poCount,
  cartTotalLabel,
  cartEmpty,
  orderPlaced,
  orderError,
  onSetQty,
  onPlace,
  onClear,
}: {
  orderCats: OrderCategory[];
  cartGroups: CartGroup[];
  cartCount: number;
  poCount: number;
  cartTotalLabel: string;
  cartEmpty: boolean;
  orderPlaced: boolean;
  orderError?: string | null;
  onSetQty: (id: string, qty: number) => void;
  onPlace: () => void;
  onClear: () => void;
}) {
  const [query, setQuery] = useState("");
  const draft = useRef<HTMLElement>(null);
  const shownCats = orderCats
    .map((g) => ({ ...g, items: g.items.filter((it) => matchesSearch(query, [it.name, it.provName])) }))
    .filter((g) => g.items.length > 0);

  return (
    <>
    <StockSearchToolbar onChange={setQuery} placeholder="Search items or providers…" label="Search items to order" />
    <div className="mt-3 grid grid-cols-[1fr_340px] items-start gap-[18px] max-lg:grid-cols-1">
      {/* Catalog, grouped by category */}
      <div className={cn("flex flex-col gap-4", searchResultsCls(query))}>
        {shownCats.length === 0 && (
          <div className="rounded-2xl border border-line bg-cream-2 px-5 py-10 text-center text-[14px] text-ink-faint">No items match.</div>
        )}
        {shownCats.map((g) => (
          <section key={g.cat} className="overflow-hidden rounded-2xl border border-line bg-cream-2">
            <div className={cn("border-b border-line-divider px-5 py-[14px]", query.trim() && "max-sm:hidden")}>
              <h3 className="font-serif text-[18px] font-semibold text-ink">{g.cat}</h3>
            </div>
            {g.items.map((it) => (
              <div
                key={it.id}
                className={cn(
                  "grid grid-cols-[1.8fr_.9fr_.8fr_.9fr_126px] items-center gap-[14px] border-b border-line-divider px-5 py-3 max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:gap-x-3 max-sm:gap-y-[2px] max-sm:px-4",
                  it.qty > 0 && "bg-cream",
                )}
              >
                <div className="min-w-0 max-sm:col-start-1 max-sm:row-start-1">
                  <div className="text-[14.5px] font-semibold text-ink">{it.name}</div>
                  <div className="text-[12px] text-ink-faint">
                    {it.unit} · {it.provName}
                    <span className="sm:hidden"> · {it.priceLabel}</span>
                  </div>
                </div>
                <div className="text-[13.5px] text-ink-nav max-sm:hidden">{it.priceLabel}</div>
                <div className={cn("text-[13px] font-semibold max-sm:col-start-1 max-sm:row-start-2", it.stockColor)}>
                  <span className="sm:hidden">On hand </span>
                  {it.stockLabel}
                </div>
                <div className="text-[12px] text-ink-faint max-sm:hidden">on hand / par</div>
                <div className="max-sm:col-start-2 max-sm:row-span-2 max-sm:row-start-1">
                  <QtyStepper qty={it.qty} label={it.name} onChange={(qty) => onSetQty(it.id, qty)} />
                </div>
              </div>
            ))}
          </section>
        ))}
      </div>

      {/* Order draft */}
      <aside ref={draft} className="sticky top-[88px] max-lg:static max-sm:scroll-mt-20 overflow-hidden rounded-2xl border border-line bg-cream-2">
        <div className="border-b border-line-divider bg-navy-deep px-[18px] py-4">
          <div className="font-serif text-[19px] font-semibold text-cream">Order draft</div>
          <div className="mt-[2px] text-[12.5px] text-sidebar-idle">
            {cartCount} items · {poCount} purchase order(s)
          </div>
        </div>

        {cartEmpty && !orderPlaced && (
          <div className="px-5 py-[34px] text-center text-[13.5px] leading-[1.55] text-ink-faint">
            No items yet.
            <br />
            Add products, or tap
            <br />
            <b className="text-navy">Auto-fill reorder</b> to top up.
          </div>
        )}

        {orderPlaced && (
          <div className="px-5 py-[26px] text-center">
            <div className="mx-auto flex size-11 items-center justify-center rounded-full bg-sage-tint text-[22px] text-sage">
              ✓
            </div>
            <div className="mt-3 text-[14.5px] font-semibold text-ink">Order sent</div>
            <div className="mt-1 text-[13px] text-ink-faint">
              Purchase orders recorded for each provider.
            </div>
          </div>
        )}

        {!cartEmpty &&
          cartGroups.map((cg) => (
            <div key={cg.prov} className="border-b border-line-divider px-[18px] py-[13px]">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[12px] font-bold uppercase tracking-[.4px] text-ink-meta">
                  {cg.provName}
                </span>
                <span className="text-[12.5px] font-semibold text-ink-soft">{cg.subtotalLabel}</span>
              </div>
              {cg.lines.map((ln) => (
                <div key={ln.id} className="flex items-center justify-between gap-[10px] py-[3px]">
                  <span className="min-w-0 text-[13px] text-ink-nav">
                    {ln.qty} × {ln.name}
                  </span>
                  <span className="shrink-0 text-[12.5px] text-ink-faint">{ln.lineLabel}</span>
                </div>
              ))}
            </div>
          ))}

        <div className="px-[18px] py-4">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-[14px] font-semibold text-ink-soft">Total (excl. GST)</span>
            <span className="font-serif text-[22px] text-ink">{cartTotalLabel}</span>
          </div>
          {orderError && <p className="text-rust text-[13px] mt-2">{orderError}</p>}
          <button
            type="button"
            onClick={onPlace}
            className="w-full rounded-[11px] bg-navy py-[13px] text-[14.5px] font-semibold text-cream"
          >
            Place order
          </button>
          <button
            type="button"
            onClick={onClear}
            className="w-full pt-[10px] pb-[2px] text-[13px] font-semibold text-rust"
          >
            Clear draft
          </button>
        </div>
      </aside>
    </div>
    {!cartEmpty && (
      <PhoneActionBar>
        <button
          type="button"
          onClick={() => draft.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
          className="flex h-[50px] w-full items-center justify-between rounded-[11px] bg-navy px-4 text-[14.5px] font-semibold text-cream"
        >
          <span>Review order ({cartCount})</span>
          <span>{cartTotalLabel}</span>
        </button>
      </PhoneActionBar>
    )}
    </>
  );
}
