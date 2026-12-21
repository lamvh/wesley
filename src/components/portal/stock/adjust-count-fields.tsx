"use client";

import { cn } from "@/lib/utils";
import { stockFieldCls, stockLabelCls } from "@/components/portal/stock/stock-field-classes";
import { formatStockQty } from "@/lib/stock-pack";
import type { Product } from "@/types/domain";

// The Adjust count block of the stock in/out window: what is actually on the
// shelf, entered as whole packs plus loose pieces when the item has a pack
// size, with the difference from the recorded balance shown before saving.

export interface CountInput {
  packs: string;
  loose: string;
}

/** Counted quantity in the item's smallest unit, or null while nothing is entered. */
export function countedFrom(value: CountInput, product: Product): number | null {
  if (value.packs.trim() === "" && value.loose.trim() === "") return null;
  const packs = Number(value.packs) || 0;
  const loose = product.packSize ? Number(value.loose) || 0 : 0;
  return packs * (product.packSize ?? 1) + loose;
}

export function AdjustCountFields({
  product,
  value,
  onChange,
  autoFocus,
}: {
  product: Product;
  value: CountInput;
  onChange: (value: CountInput) => void;
  autoFocus?: boolean;
}) {
  const counted = countedFrom(value, product);
  const diff = counted === null ? 0 : counted - product.qtyNow;
  const numberProps = { type: "number", inputMode: "numeric", min: "0", step: "1", placeholder: "0" } as const;

  return (
    <div>
      <span className={stockLabelCls}>Counted on the shelf</span>
      <div className={cn("grid gap-2", product.packSize ? "grid-cols-2" : "grid-cols-1")}>
        <label className="flex items-center gap-2">
          <input
            {...numberProps}
            value={value.packs}
            onChange={(e) => onChange({ ...value, packs: e.target.value })}
            aria-label={`Counted, ${product.unit || "units"}`}
            autoFocus={autoFocus}
            className={stockFieldCls}
          />
          {product.unit && <span className="shrink-0 text-[13px] font-semibold text-ink-muted">{product.unit}</span>}
        </label>
        {product.packSize && (
          <label className="flex items-center gap-2">
            <span className="shrink-0 text-[13px] font-semibold text-ink-muted">+</span>
            <input
              {...numberProps}
              value={value.loose}
              onChange={(e) => onChange({ ...value, loose: e.target.value })}
              aria-label={`Counted, loose ${product.smallUnit}`}
              className={stockFieldCls}
            />
            <span className="shrink-0 text-[13px] font-semibold text-ink-muted">{product.smallUnit}</span>
          </label>
        )}
      </div>
      {counted !== null && (
        <p
          role="status"
          className={cn("mt-2 text-[13px] font-semibold", diff === 0 ? "text-ink-muted" : diff > 0 ? "text-sage" : "text-rust")}
        >
          {diff === 0
            ? "Matches what is on hand - nothing to adjust"
            : `${diff > 0 ? "+" : "−"}${formatStockQty(Math.abs(diff), product)} · recorded as Adjusted`}
        </p>
      )}
    </div>
  );
}
