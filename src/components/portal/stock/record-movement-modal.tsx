"use client";

import { startTransition, useActionState, useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { recordMovement } from "@/lib/actions/stock";
import { DestRows, type DestRow } from "@/components/portal/stock/dest-rows";
import { ProductImage } from "@/components/portal/stock/product-image";
import { SearchSelect } from "@/components/portal/stock/search-select";
import { UnitToggle } from "@/components/portal/stock/unit-toggle";
import { formatStockQty, unitFactor } from "@/lib/stock-pack";
import type { RoomDestOption } from "@/lib/stock-dest-options";
import type { MovementDir, Product, Provider } from "@/types/domain";

// Record a stock in/out from anywhere on the page: opened blank from the
// header, or with the item already filled in from its row. A direction toggle,
// item, an IN block (qty/provider/price) or an OUT block (per-room issue rows
// via DestRows + received-by), date and note, with the resulting balance shown
// before saving. Centred dialog on desktop, bottom sheet on phones.
//
// The parent mounts it with a fresh `key` per entry, so "Save & next" simply
// remounts it. Fields are controlled because React resets uncontrolled ones
// after every form action, which would wipe the entry when saving fails.

// 16px on phones: iOS zooms the page into any smaller focused field.
const fieldCls =
  "w-full rounded-[11px] border border-input bg-cream-2 px-3 py-[10px] text-[14px] text-ink outline-none focus:border-navy max-sm:text-[16px]";
const labelCls = "mb-[5px] block text-[12.5px] font-bold text-ink-soft";

/** Today on this device's calendar (toISOString would give the UTC day, which
 *  is still yesterday during a New Zealand morning). */
function todayIso(): string {
  return new Date().toLocaleDateString("en-CA");
}

export interface RecordMovementStart {
  dir: MovementDir;
  productId: string;
  date?: string;
  /** Confirmation of the entry just saved, when continuing with the next one. */
  saved?: string;
}

export function RecordMovementModal({
  start,
  products,
  providers,
  roomOptions,
  onNext,
  onClose,
}: {
  start: RecordMovementStart;
  products: Product[];
  providers: Provider[];
  roomOptions: RoomDestOption[];
  /** Saved, and the user wants to enter another one. */
  onNext: (next: RecordMovementStart) => void;
  onClose: () => void;
}) {
  const [state, action, pending] = useActionState(recordMovement, {});
  const [dir, setDir] = useState<MovementDir>(start.dir);
  const [productId, setProductId] = useState(start.productId);
  const [fields, setFields] = useState({ qty: "", date: start.date ?? todayIso(), provider: "", price: "", receiver: "", note: "" });
  const bind = (key: keyof typeof fields) => ({
    name: key,
    value: fields[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      const { value } = e.target;
      setFields((f) => ({ ...f, [key]: value }));
    },
  });

  // Row ids are only for React keys (add/remove stability) - start at 1
  // since the initial row below is hardcoded as id 0.
  const rowId = useRef(1);
  const [dests, setDests] = useState<DestRow[]>([{ id: 0, key: "", room: "", person: "", qty: 0 }]);

  // Product options for the item picker. The supplier code is searchable but
  // not shown - staff know items by name, purchasing knows them by code.
  const itemOptions = useMemo(
    () =>
      products.map((p) => ({
        value: p.id,
        label: p.name,
        hint: formatStockQty(p.qtyNow, p),
        keywords: `${p.id} ${p.cat} ${p.description ?? ""}`,
      })),
    [products],
  );

  const product = products.find((p) => p.id === productId);
  // Deliveries come in packs, issues are mostly loose pieces; either can be
  // switched, and the choice resets with the item or direction.
  const smallUnit = product?.packSize ? product.smallUnit : undefined;
  const [pickedUnit, setPickedUnit] = useState<string | null>(null);
  const unit = smallUnit ? (pickedUnit ?? (dir === "in" ? product!.unit : smallUnit)) : (product?.unit ?? "");
  const factor = product ? (unitFactor(unit, product) ?? 1) : 1;
  const qty = dir === "in" ? Number(fields.qty) || 0 : dests.reduce((a, d) => a + (Number(d.qty) || 0), 0);
  const after = product ? product.qtyNow + (dir === "in" ? qty : -qty) * factor : 0;
  const tooMuch = Boolean(product) && after < 0;

  // What to do once the save lands, captured at submit time: by the time the
  // action settles the product list already carries the new balance.
  const onSaved = useRef<() => void>(() => {});
  const again = useRef(false);
  const wasPending = useRef(false);
  useEffect(() => {
    if (wasPending.current && !pending && !state.error) onSaved.current();
    wasPending.current = pending;
  }, [pending, state.error]);

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    // Submitted by hand: React resets selects after a form action, which would
    // show "None" for a provider still chosen when a save is refused.
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const saved = `${dir === "in" ? "+" : "−"}${qty} ${unit} ${product?.name ?? ""}`;
    onSaved.current = again.current ? () => onNext({ dir, productId: "", date: fields.date, saved }) : onClose;
    startTransition(() => action(data));
  }

  function updateDest(id: number, patch: Partial<DestRow>) {
    setDests((rows) => rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }
  function addDest() {
    setDests((rows) => [...rows, { id: rowId.current++, key: "", room: "", person: "", qty: 0 }]);
  }
  function removeDest(id: number) {
    setDests((rows) => (rows.length > 1 ? rows.filter((r) => r.id !== id) : rows));
  }

  const blocked = pending || !product || qty <= 0 || tooMuch;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[205] flex items-center justify-center bg-navy-deep/50 p-6 backdrop-blur-sm max-sm:items-end max-sm:p-0"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Record stock movement"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Escape" && !e.defaultPrevented) onClose();
        }}
        className="max-h-[92dvh] w-[520px] max-w-full overflow-y-auto rounded-[18px] border border-line-soft bg-cream max-sm:w-full max-sm:rounded-b-none"
      >
        <form onSubmit={onSubmit} className="flex flex-col gap-3 p-5 max-sm:p-4">
          <input type="hidden" name="dir" value={dir} />
          <input type="hidden" name="unit" value={unit} />
          {dir === "out" && (
            <input
              type="hidden"
              name="dests"
              value={JSON.stringify(dests.map(({ room, person, home, qty }) => ({ room, person, home, qty })))}
            />
          )}

          <div className="flex items-center gap-3">
            <div className="grid flex-1 grid-cols-2 gap-2">
              {(["in", "out"] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={dir === d}
                  onClick={() => {
                    setDir(d);
                    setPickedUnit(null);
                  }}
                  className={cn(
                    "cursor-pointer rounded-[10px] border py-[10px] text-[14px] font-semibold transition",
                    dir !== d
                      ? "border-line-soft bg-cream-2 text-ink-soft"
                      : d === "in"
                        ? "border-sage bg-sage text-cream"
                        : "border-rust bg-rust text-cream",
                  )}
                >
                  {d === "in" ? "+ Stock in" : "− Stock out"}
                </button>
              ))}
            </div>
            <button type="button" onClick={onClose} aria-label="Close" className="cursor-pointer px-1 text-[26px] leading-none text-ink-faint">
              ×
            </button>
          </div>

          {start.saved && (
            <p role="status" className="rounded-[10px] bg-sage-tint px-3 py-2 text-[13px] font-semibold text-sage">
              Saved: {start.saved}
            </p>
          )}

          <div>
            <span className={labelCls}>Item</span>
            <SearchSelect
              options={itemOptions}
              value={productId}
              onChange={(id) => {
                setProductId(id);
                setPickedUnit(null);
              }}
              name="productId"
              ariaLabel="Item"
              placeholder={products.length === 0 ? "No items in catalog" : "Search items…"}
              emptyLabel="No item matches"
              className={fieldCls}
            />
            {product && (
              <div className="mt-2 flex items-center gap-3">
              {product.imageUrl && <ProductImage src={product.imageUrl} alt={product.name} iconSize={22} className="size-16" />}
              <p className={cn("text-[13px] font-semibold", tooMuch ? "text-high" : "text-ink-muted")}>
                {tooMuch
                  ? `Only ${formatStockQty(product.qtyNow, product)} in stock`
                  : product.packSize
                    ? `On hand ${formatStockQty(product.qtyNow, product)}${qty > 0 ? ` → ${formatStockQty(after, product)}` : ""}`
                    : `On hand ${product.qtyNow}${qty > 0 ? ` → ${after}` : ""} ${unit}`}
              </p>
              </div>
            )}
          </div>

          {product && smallUnit && (
            <UnitToggle
              units={[product.unit, smallUnit]}
              value={unit}
              hint={`1 ${product.unit} = ${product.packSize} ${smallUnit}`}
              onChange={setPickedUnit}
            />
          )}

          {dir === "in" ? (
            <div className="grid grid-cols-3 gap-3 max-sm:grid-cols-2">
              <label className="max-sm:col-span-2">
                <span className={labelCls}>Quantity{smallUnit ? ` (${unit})` : ""}</span>
                <input {...bind("qty")} type="number" inputMode="numeric" min="1" step="1" placeholder="0" required autoFocus={Boolean(start.productId)} className={fieldCls} />
              </label>
              <label>
                <span className={labelCls}>Provider</span>
                <select {...bind("provider")} className={fieldCls}>
                  <option value="">None</option>
                  {providers.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </label>
              <label>
                <span className={labelCls}>{smallUnit ? `Price per ${unit} ($)` : "Unit price ($)"}</span>
                <input {...bind("price")} type="number" inputMode="decimal" min="0" step="0.01" placeholder="0.00" className={fieldCls} />
              </label>
            </div>
          ) : (
            <DestRows dests={dests} unit={unit} roomOptions={roomOptions} onUpdate={updateDest} onAdd={addDest} onRemove={removeDest} />
          )}

          <div className={cn("grid gap-3", dir === "out" ? "grid-cols-2" : "grid-cols-1")}>
            {dir === "out" && (
              <label>
                <span className={labelCls}>Received by</span>
                <input {...bind("receiver")} placeholder="Staff who collected" className={fieldCls} />
              </label>
            )}
            <label>
              <span className={labelCls}>Date</span>
              <input {...bind("date")} type="date" required className={fieldCls} />
            </label>
          </div>
          <label>
            <span className={labelCls}>Note</span>
            <input {...bind("note")} placeholder="Optional" className={fieldCls} />
          </label>

          {state.error && (
            <p role="alert" className="rounded-[10px] border border-high/30 bg-high-tint px-[13px] py-[10px] text-[13px] font-medium text-high">
              {state.error}
            </p>
          )}

          {/* Save comes first in the markup so Enter triggers it, not "Save & next". */}
          <div className="sticky bottom-0 -mx-5 -mb-5 flex flex-row-reverse gap-2 border-t border-line bg-cream px-5 py-3 max-sm:-mx-4 max-sm:-mb-4 max-sm:px-4 max-sm:pb-[max(12px,env(safe-area-inset-bottom))]">
            <button
              type="submit"
              disabled={blocked}
              onClick={() => {
                again.current = false;
              }}
              className={cn(
                "flex-1 cursor-pointer rounded-[11px] py-3 text-[14.5px] font-semibold text-cream transition disabled:cursor-not-allowed disabled:opacity-50",
                dir === "in" ? "bg-sage" : "bg-rust",
              )}
            >
              {pending ? "Saving…" : "Save"}
            </button>
            <button
              type="submit"
              disabled={blocked}
              onClick={() => {
                again.current = true;
              }}
              className="flex-1 cursor-pointer rounded-[11px] border border-line-soft bg-cream-2 py-3 text-[14.5px] font-semibold text-navy disabled:cursor-not-allowed disabled:opacity-50"
            >
              Save & next item
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
