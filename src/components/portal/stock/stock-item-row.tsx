import { cn } from "@/lib/utils";
import { stockLevel } from "@/lib/design-meta";
import { Icon } from "@/components/shared/icons";
import type { Product } from "@/types/domain";

// One inventory line: status dot / name + par+provider+price / level bar /
// qty / status pill / history-edit-delete actions. Dot/bar/pill colour all
// derive from qty vs par (stockLevel helper). Clicking anywhere on the row opens
// the in/out history: the name is a button stretched over the row (so keyboard
// and screen readers get it too), with edit/delete layered above it. Private to
// the inventory tab.
export function StockItemRow({
  product,
  providerName,
  onHistory,
  onEdit,
  onDelete,
}: {
  product: Product;
  providerName: string;
  onHistory: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { status, pct, swatch } = stockLevel(product.qtyNow, product.par);

  return (
    // Desktop: one line. Phone (<640px): flex-wrap drops the pill + actions
    // cluster onto a second line so name and qty keep the full width.
    <div className="relative flex flex-wrap items-center gap-x-4 gap-y-[10px] border-b border-line-divider px-5 py-[13px] transition-colors hover:bg-cream max-sm:px-4">
      <span className={cn("size-[9px] shrink-0 rounded-full", swatch.dot)} />
      <div className="min-w-0 flex-1">
        <button
          type="button"
          onClick={onHistory}
          className="cursor-pointer text-left text-[14.5px] font-semibold text-ink outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-navy"
        >
          {product.name}
        </button>
        <div className="text-[12.5px] text-ink-faint">
          Par {product.par} {product.unit} · {providerName} · ${product.price.toFixed(2)}
        </div>
      </div>
      <div className="w-[140px] max-sm:hidden">
        <div className="h-[7px] overflow-hidden rounded-full bg-line-soft">
          <div className={cn("h-full rounded-full", swatch.dot)} style={{ width: `${pct}%` }} />
        </div>
      </div>
      <div className="w-[88px] shrink-0 text-right text-[14px] font-semibold text-ink-soft max-sm:w-auto">
        {product.qtyNow} {product.unit}
      </div>
      <div className="flex shrink-0 items-center gap-4 max-sm:w-full max-sm:pl-[25px]">
        <div className="w-[86px] text-right max-sm:w-auto max-sm:text-left">
          <span className={cn("rounded-full px-[11px] py-[5px] text-[12px] font-semibold", swatch.badge)}>
            {status}
          </span>
        </div>
        <div className="relative z-10 flex shrink-0 gap-[6px] max-sm:ml-auto max-sm:gap-2">
          <button
            type="button"
            onClick={onHistory}
            title="In/out history"
            aria-label="In/out history"
            className="flex size-8 items-center justify-center rounded-[9px] border border-line-soft bg-cream-2 text-ink-muted max-sm:size-10"
          >
            <Icon name="history" size={16} />
          </button>
          <button
            type="button"
            onClick={onEdit}
            title="Edit"
            aria-label="Edit"
            className="flex size-8 items-center justify-center rounded-[9px] border border-line-soft bg-cream-2 text-navy max-sm:size-10"
          >
            <Icon name="edit" size={16} />
          </button>
          <button
            type="button"
            onClick={onDelete}
            title="Remove"
            aria-label="Remove"
            className="flex size-8 items-center justify-center rounded-[9px] border border-rust/25 bg-rust-tint text-rust max-sm:size-10"
          >
            <Icon name="trash" size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
