import { cn } from "@/lib/utils";
import { StockItemRow } from "@/components/portal/stock/stock-item-row";
import type { MovementDir, Product } from "@/types/domain";

// A supply category card: header strip (title + item count) over its rows.
// Private to the inventory tab - providerName/actions are resolved by the
// caller so this component stays a thin presentational wrapper.
export function StockGroup({
  category,
  products,
  searching,
  providerNameFor,
  onHistory,
  onRecord,
  onEdit,
}: {
  category: string;
  products: Product[];
  /** Search results: phones drop the header to fit more rows. */
  searching: boolean;
  providerNameFor: (product: Product) => string;
  onHistory: (product: Product) => void;
  onRecord: (product: Product, dir: MovementDir) => void;
  onEdit: (product: Product) => void;
}) {
  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-cream-2">
      <div className={cn("flex items-center gap-[10px] border-b border-line-divider px-5 py-[7px] max-sm:px-3", searching && "max-sm:hidden")}>
        <h3 className="flex-1 font-serif text-[16px] font-semibold text-ink">{category}</h3>
        <span className="text-[12.5px] text-ink-faint">{products.length} {products.length === 1 ? "item" : "items"}</span>
      </div>
      <div>
        {products.map((product) => (
          <StockItemRow
            key={product.id}
            product={product}
            providerName={providerNameFor(product)}
            onHistory={() => onHistory(product)}
            onRecord={(dir) => onRecord(product, dir)}
            onEdit={() => onEdit(product)}
          />
        ))}
      </div>
    </section>
  );
}
