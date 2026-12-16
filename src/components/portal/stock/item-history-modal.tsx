"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { getItemHistory } from "@/lib/actions/stock";
import { isAdjustment } from "@/lib/stock-adjustment";
import { formatStockQty } from "@/lib/stock-pack";
import { ProductDetails } from "@/components/portal/stock/product-details";
import type { MovementDir, Product, StockMovement } from "@/types/domain";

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
  onRecord: (product: Product, dir: MovementDir) => void;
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

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[205] flex items-center justify-center bg-navy-deep/50 p-6 max-sm:p-3 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-[680px] max-w-full flex-col rounded-[18px] border border-line-soft bg-cream"
      >
        <div className="flex items-start justify-between border-b border-line px-[26px] py-4 max-sm:px-4">
          <div className="min-w-0">
            <h3 className="font-serif text-[21px] font-semibold leading-tight text-ink">{product.name}</h3>
            <p className="mt-[5px] text-[13px] text-ink-muted">{facts.join(" · ")}</p>
          </div>
          <div className="ml-4 flex shrink-0 items-center gap-4">
          <button
            type="button"
            onClick={() => onEdit(product)}
            className="cursor-pointer rounded-[9px] border border-line-soft bg-cream-2 px-3 py-[6px] text-[13px] font-semibold text-navy"
          >
            Edit
          </button>
          <button
            type="button"
            onClick={() => onDelete(product)}
            className="cursor-pointer rounded-[9px] border border-rust/25 bg-rust-tint px-3 py-[6px] text-[13px] font-semibold text-rust"
          >
            Remove
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="cursor-pointer text-[26px] leading-none text-ink-faint"
          >
            ×
          </button>
          </div>
        </div>

        <div className="overflow-y-auto">
        <div className="grid grid-cols-2 gap-3 px-[26px] pt-4 max-sm:px-4">
          <button
            type="button"
            onClick={() => onRecord(product, "in")}
            className="cursor-pointer rounded-[11px] bg-sage py-[11px] text-[14px] font-semibold text-cream"
          >
            + Stock in
          </button>
          <button
            type="button"
            onClick={() => onRecord(product, "out")}
            disabled={product.qtyNow <= 0}
            className="cursor-pointer rounded-[11px] bg-rust py-[11px] text-[14px] font-semibold text-cream disabled:cursor-not-allowed disabled:opacity-40"
          >
            − Stock out
          </button>
        </div>
        <ProductDetails product={product} />
        <div className="flex gap-3 border-b border-line-divider px-[26px] py-3 max-sm:px-4">
          <div className="flex flex-1 items-center justify-between rounded-xl bg-sage-tint px-4 py-2">
            <div className="text-[12px] font-semibold text-sage">Total received</div>
            <div className="font-serif text-[20px] leading-none text-sage">+{product.packSize ? formatStockQty(totalIn, product) : totalIn}</div>
          </div>
          <div className="flex flex-1 items-center justify-between rounded-xl bg-rust-tint px-4 py-2">
            <div className="text-[12px] font-semibold text-rust">Total issued</div>
            <div className="font-serif text-[20px] leading-none text-rust">−{product.packSize ? formatStockQty(totalOut, product) : totalOut}</div>
          </div>
        </div>

        <div>
          <div className="grid grid-cols-[104px_76px_1fr_104px] max-sm:grid-cols-[70px_64px_1fr_72px] max-sm:px-4 gap-3 border-b border-line-divider px-[26px] py-3 text-[11.5px] font-bold uppercase tracking-[.4px] text-ink-faint">
            <div>Date</div>
            <div>Move</div>
            <div>Details</div>
            <div className="text-right">On hand</div>
          </div>

          {moves.map((m) => (
            <div
              key={m.id}
              className="grid grid-cols-[104px_76px_1fr_104px] max-sm:grid-cols-[70px_64px_1fr_72px] max-sm:px-4 items-center gap-3 border-b border-line-divider px-[26px] py-[9px]"
            >
              <div className="text-[12.5px] text-ink-muted">
                {formatDate(m.date)}
                <div className="mt-[2px] text-[11px] text-ink-faint">{m.by}</div>
              </div>
              <div>
                <span
                  className={cn(
                    "whitespace-nowrap rounded-full px-[9px] py-1 text-[11.5px] font-bold",
                    m.dir === "in" ? "bg-sage-tint text-sage" : "bg-rust-tint text-rust",
                  )}
                >
                  {m.dir === "in" ? "+" : "−"}{m.qty}{product.packSize ? ` ${m.unit}` : ""}
                </span>
              </div>
              <div className="min-w-0 text-[12.5px] text-ink-soft">
                {detailsFor(m)}
                {m.note && <div className="mt-[2px] text-[11.5px] text-ink-faint">{m.note}</div>}
              </div>
              <div className="text-right text-[13.5px] font-semibold text-ink">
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
