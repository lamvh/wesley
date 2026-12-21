"use client";

import { useMemo } from "react";
import { cn } from "@/lib/utils";
import { ProductImage } from "@/components/portal/stock/product-image";
import { SearchSelect } from "@/components/portal/stock/search-select";
import { stockFieldCls, stockLabelCls } from "@/components/portal/stock/stock-field-classes";
import { formatStockQty } from "@/lib/stock-pack";
import type { Product } from "@/types/domain";

// The Item field of the stock in/out window: type-to-find picker, then the
// chosen item's photo and its balance line (on hand → after this entry).
export function RecordItemPicker({
  products,
  productId,
  product,
  balance,
  warn,
  onChange,
}: {
  products: Product[];
  productId: string;
  product: Product | undefined;
  /** "On hand 12 box → 10 box", or the reason the entry can't be saved. */
  balance: string;
  warn: boolean;
  onChange: (productId: string) => void;
}) {
  // The supplier code is searchable but not shown - staff know items by
  // name, purchasing knows them by code.
  const options = useMemo(
    () =>
      products.map((p) => ({
        value: p.id,
        label: p.name,
        hint: formatStockQty(p.qtyNow, p),
        keywords: `${p.id} ${p.code ?? ""} ${p.cat} ${p.description ?? ""}`,
      })),
    [products],
  );

  return (
    <div>
      <span className={stockLabelCls}>Item</span>
      <SearchSelect
        options={options}
        value={productId}
        onChange={onChange}
        name="productId"
        ariaLabel="Item"
        placeholder={products.length === 0 ? "No items in catalog" : "Search items…"}
        emptyLabel="No item matches"
        className={stockFieldCls}
      />
      {product && (
        <div className="mt-2 flex items-center gap-3">
          {product.imageUrl && <ProductImage src={product.imageUrl} alt={product.name} iconSize={22} className="size-16" />}
          <p className={cn("text-[13px] font-semibold", warn ? "text-high" : "text-ink-muted")}>{balance}</p>
        </div>
      )}
    </div>
  );
}
