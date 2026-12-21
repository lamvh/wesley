"use client";

import { SuggestionChips, type Suggestion } from "@/components/portal/stock/suggestion-chips";
import { stockFieldCls, stockLabelCls } from "@/components/portal/stock/stock-field-classes";
import type { Provider } from "@/types/domain";

// The Stock in block of the stock in/out window: quantity, provider and unit
// price. The provider starts as the item's usual one and the price offers the
// last delivery's and the catalogue's, so a routine delivery is mostly taps.

export type StockInKey = "qty" | "provider" | "price";

export function StockInFields({
  values,
  unitLabel,
  priceLabel,
  providers,
  priceSuggestions,
  autoFocus,
  onChange,
}: {
  values: Record<StockInKey, string>;
  /** Shown after "Quantity" when the item has two units, e.g. "bag". */
  unitLabel?: string;
  priceLabel: string;
  providers: Provider[];
  priceSuggestions: Suggestion[];
  autoFocus?: boolean;
  onChange: (key: StockInKey, value: string) => void;
}) {
  const bind = (key: StockInKey) => ({
    name: key,
    value: values[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => onChange(key, e.target.value),
  });

  return (
    <div className="grid grid-cols-3 gap-3 max-sm:grid-cols-2">
      <label className="max-sm:col-span-2">
        <span className={stockLabelCls}>Quantity{unitLabel ? ` (${unitLabel})` : ""}</span>
        <input {...bind("qty")} type="number" inputMode="numeric" min="1" step="1" placeholder="0" required autoFocus={autoFocus} className={stockFieldCls} />
      </label>
      <label>
        <span className={stockLabelCls}>Provider</span>
        <select {...bind("provider")} className={stockFieldCls}>
          <option value="">None</option>
          {providers.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </label>
      <div>
        <label>
          <span className={stockLabelCls}>{priceLabel}</span>
          <input {...bind("price")} type="number" inputMode="decimal" min="0" step="0.01" placeholder="0.00" className={stockFieldCls} />
        </label>
        <SuggestionChips ariaLabel="Suggested prices" items={priceSuggestions} current={values.price} onPick={(v) => onChange("price", v)} />
      </div>
    </div>
  );
}
