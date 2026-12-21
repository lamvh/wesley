import { cn } from "@/lib/utils";
import { stockLevel } from "@/lib/design-meta";
import { ProductImage } from "@/components/portal/stock/product-image";
import { Icon } from "@/components/shared/icons";
import { formatStockQty, onHandInPacks } from "@/lib/stock-pack";
import type { MovementDir, Product } from "@/types/domain";

const moveBtn =
  "flex h-[30px] cursor-pointer items-center justify-center gap-1 rounded-[8px] border px-[10px] text-[12.5px] font-bold max-sm:size-11 max-sm:rounded-[11px] max-sm:px-0 max-sm:text-[19px]";

// One compact inventory line: photo with status dot / name / note + description / status
// pill (only when something needs attention) / qty + level bar / in, out, edit. Par, provider and price only appear
// once they are recorded, so empty values take no room. Clicking anywhere on
// the row opens the item (details + in/out history): the name is a button
// stretched over the row (so keyboard and screen readers get it too), with the
// buttons layered above it. Remove lives in the opened item, away from the
// buttons used all day. Private to the inventory tab.
export function StockItemRow({
  product,
  providerName,
  onHistory,
  onRecord,
  onEdit,
}: {
  product: Product;
  providerName: string;
  onHistory: () => void;
  onRecord: (dir: MovementDir) => void;
  onEdit: () => void;
}) {
  const { status, pct, swatch } = stockLevel(onHandInPacks(product), product.par);
  const facts = [
    product.code && `#${product.code}`,
    product.packSize && `1 ${product.unit} = ${product.packSize} ${product.smallUnit}`,
    product.par > 0 && `Par ${product.par}${product.packSize ? ` ${product.unit}` : ""}`,
    product.prov && providerName,
    product.price > 0 && `$${product.price.toFixed(2)}`,
  ].filter(Boolean);
  const hasInfo = Boolean(product.note || product.description || facts.length);

  return (
    // Desktop: name and info side by side on one line. Below 1024px the info
    // drops under the name; on phones Edit moves into the opened item and
    // in/out shrink to +/- buttons.
    <div className="relative flex items-center gap-3 border-b border-line-divider px-5 py-[5px] transition-colors last:border-b-0 hover:bg-cream max-sm:gap-2 max-sm:px-3 max-sm:py-2">
      <span className="relative shrink-0">
        <ProductImage src={product.imageUrl} alt="" className="size-[34px] max-sm:size-11" />
        <span className={cn("absolute -right-[3px] -top-[3px] size-[9px] rounded-full border-2 border-cream-2", swatch.dot)} />
      </span>
      <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] items-center gap-x-5 max-lg:grid-cols-1">
        <button
          type="button"
          onClick={onHistory}
          className="cursor-pointer text-left text-[14px] font-semibold leading-snug text-ink outline-none max-sm:text-[15px] after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-navy"
        >
          {product.name}
        </button>
        {/* Phone: quantity and status under the name, which keeps its full width. */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-[2px] text-[13.5px] font-semibold text-ink-soft sm:hidden">
          {formatStockQty(product.qtyNow, product)}
          {status !== "In stock" && (
            <span className={cn("rounded-full px-2 py-[1px] text-[11px]", swatch.badge)}>{status}</span>
          )}
        </div>
        {hasInfo && (
          <div className="min-w-0 text-[12.5px] leading-snug text-ink-muted">
            {product.note && <div className="truncate font-medium text-ink-soft" title={product.note}>{product.note}</div>}
            {product.description && <div className="truncate max-sm:hidden" title={product.description}>{product.description}</div>}
            {facts.length > 0 && <div className="truncate text-ink-faint max-sm:hidden">{facts.join(" · ")}</div>}
          </div>
        )}
      </div>
      {status !== "In stock" && (
        <span className={cn("shrink-0 whitespace-nowrap rounded-full max-sm:hidden px-[9px] py-[3px] text-[11.5px] font-semibold", swatch.badge)}>
          {status}
        </span>
      )}
      <div className="min-w-[72px] shrink-0 text-right text-[14px] font-semibold text-ink-soft max-sm:hidden">
        {product.packSize ? (
          <span className="text-[13px]">{formatStockQty(product.qtyNow, product)}</span>
        ) : (
          <>
            {product.qtyNow} <span className="text-[12.5px] font-medium text-ink-muted">{product.unit}</span>
          </>
        )}
        {product.par > 0 && (
          <div className="mt-[3px] h-1 overflow-hidden rounded-full bg-line-soft">
            <div className={cn("h-full rounded-full", swatch.dot)} style={{ width: `${pct}%` }} />
          </div>
        )}
      </div>
      <div className="relative z-10 flex shrink-0 gap-[6px]">
        <button
          type="button"
          onClick={() => onRecord("in")}
          aria-label={`Stock in: ${product.name}`}
          className={cn(moveBtn, "border-sage/25 bg-sage-tint text-sage")}
        >
          +<span className="max-sm:hidden">In</span>
        </button>
        <button
          type="button"
          onClick={() => onRecord("out")}
          disabled={product.qtyNow <= 0}
          aria-label={`Stock out: ${product.name}`}
          className={cn(moveBtn, "border-rust/25 bg-rust-tint text-rust disabled:cursor-not-allowed disabled:opacity-35")}
        >
          −<span className="max-sm:hidden">Out</span>
        </button>
        <button
          type="button"
          onClick={onEdit}
          title="Edit"
          aria-label={`Edit ${product.name}`}
          className="flex size-[30px] cursor-pointer items-center justify-center rounded-[8px] border border-line-soft bg-cream-2 text-navy max-sm:hidden"
        >
          <Icon name="edit" size={14} />
        </button>
      </div>
    </div>
  );
}
