"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { getItemHistory } from "@/lib/actions/stock";
import { isAdjustment } from "@/lib/stock-adjustment";
import { formatStockQty } from "@/lib/stock-pack";
import { ProductDetails } from "@/components/portal/stock/product-details";
import type { Product, StockMovement } from "@/types/domain";
import type { RecordMode } from "@/components/portal/stock/record-mode-toggle";

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-NZ", { day: "numeric", month: "short", year: "numeric" });
}

/** Human line for the "Details" column: received/provider note, or where issued stock went. */
function detailsFor(m: StockMovement): string {
  if (isAdjustment(m)) return "Adjusted";
  if (m.dir === "in") {
    return m.unitPrice ? `Received · $${m.unitPrice.toFixed(2)}/${m.unit || "unit"}` : "Received";
  }
  if (m.dests && m.dests.length > 0) {
    return m.dests
      .map((d) => `${d.room ? `${d.room} · ` : ""}${d.person} (${d.qty})`)
      .join(", ");
  }
  return m.receiver ? `Issued to ${m.receiver}` : "Issued";
}

// One product opened: its details (note, description, link), then its in/out
// history. Fetches its own data client-side via the
// getItemHistory server action once mounted. The caller keys this component
// on the product id, so switching items remounts it - `moves` naturally
// starts empty again instead of needing a setState-based reset in an effect.
export function ItemHistoryModal({
  open,
  product,
  providerName,
  onRecord,
  onEdit,
  onDelete,
  onClose,
}: {
  open: boolean;
  product: Product | null;
  providerName: string;
  onRecord: (product: Product, mode: RecordMode) => void;
  onEdit: (product: Product) => void;
  onDelete: (product: Product) => void;
  onClose: () => void;
}) {
  const [moves, setMoves] = useState<StockMovement[]>([]);

  useEffect(() => {
    if (!open || !product) return;
    let cancelled = false;
    getItemHistory(product.id).then((data) => {
      if (!cancelled) setMoves(data);
    });
    return () => {
      cancelled = true;
    };
  }, [open, product]);

  if (!open || !product) return null;

  const totalIn = moves.filter((m) => m.dir === "in").reduce((a, m) => a + m.baseQty, 0);
  const totalOut = moves.filter((m) => m.dir === "out").reduce((a, m) => a + m.baseQty, 0);

  // Only facts that are actually recorded; an unset par/price is not "0".
  const facts = [
    product.cat,
    `On hand ${formatStockQty(product.qtyNow, product)}`,
    product.packSize && `1 ${product.unit} = ${product.packSize} ${product.smallUnit}`,
    product.par > 0 && `Par ${product.par}`,
    product.prov && providerName,
    product.price > 0 && `$${product.price.toFixed(2)}`,
  ].filter(Boolean);

  // Beside the title on larger screens, a full-width row on phones.
  const manageButtons = (
    <>
      <button
        type="button"
        onClick={() => onEdit(product)}
        className="cursor-pointer rounded-[10px] border border-line-soft bg-cream-2 px-4 py-2 text-[14px] font-semibold text-navy max-sm:h-11"
      >
        Edit
      </button>
      <button
        type="button"
        onClick={() => onDelete(product)}
        className="cursor-pointer rounded-[10px] border border-rust/25 bg-rust-tint px-4 py-2 text-[14px] font-semibold text-rust max-sm:h-11"
      >
        Remove
      </button>
    </>
  );

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[205] flex items-center justify-center bg-navy-deep/50 p-6 backdrop-blur-sm max-sm:items-end max-sm:p-0"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={product.name}
        className="flex max-h-[92vh] min-h-[min(680px,92vh)] w-[960px] max-w-full flex-col rounded-[18px] border border-line-soft bg-cream max-sm:h-[96dvh] max-sm:max-h-none max-sm:w-full max-sm:rounded-b-none max-sm:pb-[env(safe-area-inset-bottom)]"
      >
        <div className="flex items-start justify-between gap-4 border-b border-line px-[30px] py-5 max-sm:px-4 max-sm:py-3">
          <div className="min-w-0">
            <h3 className="font-serif text-[26px] font-semibold leading-tight text-ink max-sm:text-[22px]">{product.name}</h3>
            <p className="mt-[6px] text-[14.5px] leading-snug text-ink-muted">{facts.join(" · ")}</p>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <div className="flex gap-3 max-sm:hidden">{manageButtons}</div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex size-10 cursor-pointer items-center justify-center text-[30px] leading-none text-ink-faint max-sm:-mr-2 max-sm:size-11"
            >
              ×
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain">
        <div className="grid grid-cols-2 gap-3 px-[30px] pt-5 max-sm:px-4 max-sm:pt-4">
          <button
            type="button"
            onClick={() => onRecord(product, "in")}
            className="cursor-pointer rounded-[11px] bg-sage py-[14px] text-[15.5px] font-semibold text-cream"
          >
            + Stock in
          </button>
          <button
            type="button"
            onClick={() => onRecord(product, "out")}
            disabled={product.qtyNow <= 0}
            className="cursor-pointer rounded-[11px] bg-rust py-[14px] text-[15.5px] font-semibold text-cream disabled:cursor-not-allowed disabled:opacity-40"
          >
            − Stock out
          </button>
          <button
            type="button"
            onClick={() => onRecord(product, "adjust")}
            className="col-span-2 cursor-pointer rounded-[11px] border border-navy/30 bg-navy-tint py-[11px] text-[14.5px] font-semibold text-navy"
          >
            Adjust count (stocktake)
          </button>
        </div>
        <div className="grid grid-cols-2 gap-3 px-4 pt-3 sm:hidden">{manageButtons}</div>
        <ProductDetails product={product} />
        <div className="flex gap-3 border-b border-line-divider px-[30px] py-4 max-sm:px-4">
          <div className="flex flex-1 items-center justify-between gap-x-3 rounded-xl bg-sage-tint px-4 py-3 max-sm:flex-col max-sm:items-start max-sm:gap-1">
            <div className="text-[13.5px] font-semibold text-sage">Total received</div>
            <div className="font-serif text-[23px] leading-none max-sm:text-[20px] text-sage">+{product.packSize ? formatStockQty(totalIn, product) : totalIn}</div>
          </div>
          <div className="flex flex-1 items-center justify-between gap-x-3 rounded-xl bg-rust-tint px-4 py-3 max-sm:flex-col max-sm:items-start max-sm:gap-1">
            <div className="text-[13.5px] font-semibold text-rust">Total issued</div>
            <div className="font-serif text-[23px] leading-none max-sm:text-[20px] text-rust">−{product.packSize ? formatStockQty(totalOut, product) : totalOut}</div>
          </div>
        </div>

        <div>
          <div className="grid max-sm:hidden grid-cols-[140px_110px_1fr_170px] gap-3 border-b border-line-divider px-[30px] py-3 text-[11.5px] font-bold uppercase tracking-[.4px] text-ink-faint">
            <div>Date</div>
            <div>Move</div>
            <div>Details</div>
            <div className="text-right">On hand</div>
          </div>

          {moves.map((m) => (
            <div
              key={m.id}
              className="grid grid-cols-[140px_110px_1fr_170px] items-center gap-3 max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:gap-y-1 max-sm:px-4 max-sm:py-3 border-b border-line-divider px-[30px] py-3"
            >
              <div className="text-[13.5px] text-ink-muted">
                {formatDate(m.date)}
                <div className="mt-[2px] text-[12.5px] text-ink-faint">{m.by}</div>
              </div>
              <div className="max-sm:justify-self-end">
                <span
                  className={cn(
                    "whitespace-nowrap rounded-full px-[9px] py-1 text-[13px] font-bold",
                    m.dir === "in" ? "bg-sage-tint text-sage" : "bg-rust-tint text-rust",
                  )}
                >
                  {m.dir === "in" ? "+" : "−"}{m.qty}{product.packSize ? ` ${m.unit}` : ""}
                </span>
              </div>
              <div className="min-w-0 text-[14px] text-ink-soft">
                {detailsFor(m)}
                {m.note && <div className="mt-[2px] text-[13px] text-ink-faint">{m.note}</div>}
              </div>
              <div className="text-right text-[14.5px] font-semibold text-ink max-sm:text-[13.5px]">
                {m.afterLabel}
              </div>
            </div>
          ))}

          {moves.length === 0 && (
            <div className="px-5 py-[38px] text-center text-[13.5px] text-ink-faint">
              No stock in or out recorded for this item yet.
            </div>
          )}
        </div>
        </div>
      </div>
    </div>
  );
}
