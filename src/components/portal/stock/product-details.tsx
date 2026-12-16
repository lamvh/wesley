import { ProductImage } from "@/components/portal/stock/product-image";
import type { Product } from "@/types/domain";

// Photo, note and description of one item, shown above its in/out history.
// Renders nothing when the item has none of them.
export function ProductDetails({ product }: { product: Product }) {
  if (!product.note && !product.description && !product.imageUrl) return null;

  return (
    <div className="flex gap-4 px-[26px] pt-4 max-sm:flex-col max-sm:px-4">
      {product.imageUrl && (
        <ProductImage src={product.imageUrl} alt={product.name} iconSize={36} className="size-[200px] rounded-xl max-sm:h-[220px] max-sm:w-full" />
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        {product.note && (
          <p className="whitespace-pre-line rounded-[10px] bg-amber-tint px-3 py-2 text-[13px] font-medium text-ink-soft">
            {product.note}
          </p>
        )}
        {product.description && (
          <p className="whitespace-pre-line text-[13.5px] leading-relaxed text-ink-soft">{product.description}</p>
        )}
      </div>
    </div>
  );
}
