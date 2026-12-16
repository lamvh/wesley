"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { ProductImage } from "@/components/portal/stock/product-image";
import { UnitsModal } from "@/components/portal/stock/units-modal";
import { saveProduct } from "@/lib/actions/stock";
import type { Product, Provider } from "@/types/domain";
import { STOCK_STORES, type StockStore } from "@/lib/stock-stores";

const CATEGORIES = [
  "Clinical & PPE",
  "Continence",
  "Housekeeping",
  "Kitchen & Nutrition",
  "Other",
] as const;

const fieldCls =
  "rounded-[11px] border border-input bg-cream-2 px-[14px] py-[10px] text-[14.5px] text-ink outline-none focus:border-navy";
const labelCls = "text-[12.5px] font-bold text-ink-soft";

function Field({
  label,
  name,
  defaultValue,
  type = "text",
  min,
  step,
  placeholder,
  required,
}: {
  label: string;
  name: string;
  defaultValue?: string | number;
  type?: string;
  min?: string;
  step?: string;
  placeholder?: string;
  required?: boolean;
}) {
  return (
    <label className="flex flex-col gap-[6px]">
      <span className={labelCls}>
        {label}
        {required && <span className="text-high"> *</span>}
      </span>
      <input
        name={name}
        type={type}
        min={min}
        step={step}
        defaultValue={defaultValue}
        placeholder={placeholder}
        required={required}
        className={fieldCls}
      />
    </label>
  );
}

// Add/edit item modal. The parent conditionally mounts this component (no
// internal `open` flag needed - mounting fresh each time resets both the
// form's default values and the useActionState result for the new item).
export function StockItemForm({
  product,
  providers,
  units,
  unitUsage,
  defaultStore,
  onClose,
}: {
  product: Product | null;
  providers: Provider[];
  units: string[];
  unitUsage: Record<string, number>;
  /** Store a NEW item is filed under: the one currently on screen. */
  defaultStore: StockStore;
  onClose: () => void;
}) {
  const [state, action, pending] = useActionState(saveProduct, {});
  // Controlled so the photo previews as soon as a link is pasted.
  const [imageUrl, setImageUrl] = useState(product?.imageUrl ?? "");
  const [unit, setUnit] = useState(product?.unit ?? "");
  const [unitsOpen, setUnitsOpen] = useState(false);
  const wasPending = useRef(false);
  const editing = Boolean(product);

  // Once a submit finishes without an error, the item is saved - close.
  useEffect(() => {
    if (wasPending.current && !pending && !state.error) {
      onClose();
    }
    wasPending.current = pending;
  }, [pending, state.error, onClose]);

  return (
    <>
    <div
      onClick={onClose}
      className="fixed inset-0 z-[200] flex items-center justify-center bg-navy-deep/50 p-6 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-[560px] max-w-full overflow-y-auto rounded-[18px] border border-line-soft bg-cream"
      >
        <div className="flex items-start justify-between border-b border-line px-[26px] py-[22px]">
          <h3 className="font-serif text-[24px] font-semibold text-ink">
            {editing ? "Edit item" : "Add item"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="cursor-pointer text-[26px] leading-none text-ink-faint"
          >
            ×
          </button>
        </div>

        <form action={action} className="flex flex-col gap-4 px-[26px] py-6">
          {product && <input type="hidden" name="id" value={product.id} />}
          {product && <input type="hidden" name="qtyShown" value={product.qtyNow} />}

          <Field
            label="Item name"
            name="name"
            defaultValue={product?.name}
            required
            placeholder="e.g. Nitrile gloves (M)"
          />

          <div className="grid grid-cols-2 gap-4">
            <label className="flex flex-col gap-[6px]">
              <span className={labelCls}>Store</span>
              <select name="store" defaultValue={product?.store ?? defaultStore} className={fieldCls}>
                {STOCK_STORES.map((s) => (
                  <option key={s.id} value={s.id}>Kho {s.label}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-[6px]">
              <span className={labelCls}>Category</span>
              <select
                name="category"
                defaultValue={product?.cat ?? STOCK_STORES.find((s) => s.id === defaultStore)?.defaultCategory ?? CATEGORIES[0]}
                className={fieldCls}
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex flex-col gap-[6px]">
            <div className="flex items-center justify-between">
              <label htmlFor="stock-item-unit" className={labelCls}>Unit</label>
              <button type="button" onClick={() => setUnitsOpen(true)} className="cursor-pointer text-[12.5px] font-semibold text-navy underline underline-offset-2">
                Manage units
              </button>
            </div>
            <select id="stock-item-unit" name="unit" value={unit} onChange={(e) => setUnit(e.target.value)} className={fieldCls}>
              <option value="">No unit</option>
              {/* Keep the item's own unit selectable even if it left the list. */}
              {(unit && !units.includes(unit) ? [unit, ...units] : units).map((u) => (
                <option key={u} value={u}>{u}</option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Field label="On hand" name="qty" type="number" min="0" defaultValue={product?.qtyNow ?? 0} />
            <Field label="Par level" name="par" type="number" min="0" defaultValue={product?.par ?? 0} />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <label className="flex flex-col gap-[6px]">
              <span className={labelCls}>Provider</span>
              <select name="provider" defaultValue={product?.prov ?? ""} className={fieldCls}>
                <option value="">No preferred provider</option>
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </label>
            <Field
              label="Unit price ($)"
              name="price"
              type="number"
              min="0"
              step="0.01"
              defaultValue={product?.price}
              placeholder="0.00"
            />
          </div>

          <Field label="Note" name="note" defaultValue={product?.note} placeholder="Short remark shown in the list, e.g. expires 03/2027" />
          <label className="flex flex-col gap-[6px]">
            <span className={labelCls}>Description</span>
            <textarea
              name="description"
              rows={3}
              defaultValue={product?.description}
              placeholder="What it is, what it is used for, pack size…"
              className={fieldCls}
            />
          </label>
          <div className="flex items-end gap-3">
            <ProductImage src={imageUrl} alt="Photo preview" iconSize={22} className="size-[68px] rounded-[11px]" />
            <label className="flex min-w-0 flex-1 flex-col gap-[6px]">
              <span className={labelCls}>Image link</span>
              <input
                name="imageUrl"
                type="url"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value.trim())}
                placeholder="https://… (address of the photo itself)"
                className={fieldCls}
              />
            </label>
          </div>

          {state.error && (
            <p role="alert" className="rounded-[10px] border border-high/30 bg-high-tint px-[13px] py-[10px] text-[13px] font-medium text-high">
              {state.error}
            </p>
          )}

          <div className="mt-1 flex justify-end gap-[10px] border-t border-line pt-5">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-[11px] border border-line-soft bg-cream-2 px-[18px] py-[11px] text-[14px] font-semibold text-ink-soft"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={pending}
              className="cursor-pointer rounded-[11px] bg-navy px-5 py-[11px] text-[14px] font-semibold text-cream disabled:cursor-not-allowed disabled:opacity-60"
            >
              {pending ? "Saving…" : editing ? "Save changes" : "Add item"}
            </button>
          </div>
        </form>
      </div>
    </div>
    {unitsOpen && (
      <UnitsModal
        units={units}
        usage={unitUsage}
        onRenamed={(from, to) => setUnit((current) => (current === from ? to : current))}
        onClose={() => setUnitsOpen(false)}
      />
    )}
    </>
  );
}
