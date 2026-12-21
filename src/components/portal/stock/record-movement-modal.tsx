"use client";

import { startTransition, useActionState, useEffect, useMemo, useRef, useState } from "react";
import { recordMovement } from "@/lib/actions/stock";
import { AdjustCountFields, countedFrom, type CountInput } from "@/components/portal/stock/adjust-count-fields";
import { RecordItemPicker } from "@/components/portal/stock/record-item-picker";
import { RecordModeToggle, RECORD_MODE_BG, type RecordMode } from "@/components/portal/stock/record-mode-toggle";
import { RecordMovementFooter } from "@/components/portal/stock/record-movement-footer";
import { StockInFields } from "@/components/portal/stock/stock-in-fields";
import { StockOutFields } from "@/components/portal/stock/stock-out-fields";
import { SuggestionChips } from "@/components/portal/stock/suggestion-chips";
import { UnitToggle } from "@/components/portal/stock/unit-toggle";
import { useDestRows } from "@/components/portal/stock/use-dest-rows";
import { stockFieldCls as fieldCls, stockLabelCls as labelCls } from "@/components/portal/stock/stock-field-classes";
import { formatStockQty, unitFactor } from "@/lib/stock-pack";
import { buildMovementSuggestions, frequentDests, lastStockIn, priceSuggestionsFor, usualProviderId } from "@/lib/stock-suggestions";
import type { RoomDestOption } from "@/lib/stock-dest-options";
import type { Product, Provider, StockMovement } from "@/types/domain";

export type { RecordMode } from "@/components/portal/stock/record-mode-toggle";

// Record a stock movement from anywhere on the page: opened blank from the
// header, or with the item already filled in from its row. Three modes: stock
// in (qty/provider/price), stock out (rooms + received-by) and adjust count
// (what is actually on the shelf; saved as an "Adjusted" movement noted
// "Count corrected: before → after · reason"). The resulting balance shows
// before saving. Fields staff fill again and again - receiver, notes, reasons,
// the item's provider, price and usual rooms - are offered as quick-picks
// learnt from the ledger. Centred dialog on desktop, bottom sheet on phones.
//
// The parent mounts it with a fresh `key` per entry, so "Save & next" simply
// remounts it. Fields are controlled because React resets uncontrolled ones
// after every form action, which would wipe the entry when saving fails.

/** Today on this device's calendar (toISOString would give the UTC day, which
 *  is still yesterday during a New Zealand morning). */
function todayIso(): string {
  return new Date().toLocaleDateString("en-CA");
}

export interface RecordMovementStart {
  dir: RecordMode;
  productId: string;
  date?: string;
  /** Confirmation of the entry just saved, when continuing with the next one. */
  saved?: string;
}

export function RecordMovementModal({
  start,
  products,
  providers,
  movements,
  roomOptions,
  onNext,
  onClose,
}: {
  start: RecordMovementStart;
  products: Product[];
  providers: Provider[];
  /** The ledger, newest first - source of the quick-pick suggestions. */
  movements: StockMovement[];
  roomOptions: RoomDestOption[];
  /** Saved, and the user wants to enter another one. */
  onNext: (next: RecordMovementStart) => void;
  onClose: () => void;
}) {
  const [state, action, pending] = useActionState(recordMovement, {});
  const [dir, setDir] = useState<RecordMode>(start.dir);
  const [productId, setProductId] = useState(start.productId);
  const product = products.find((p) => p.id === productId);
  const providerIds = providers.map((p) => p.id);
  const [fields, setFields] = useState({
    qty: "", provider: usualProviderId(movements, product, providerIds), price: "",
    receiver: "", date: start.date ?? todayIso(), note: "",
  });
  const setField = (key: keyof typeof fields, value: string) => setFields((f) => ({ ...f, [key]: value }));
  const [count, setCount] = useState<CountInput>({ packs: "", loose: "" });
  const { dests, updateDest, addDest, removeDest, pickDest } = useDestRows(roomOptions);

  const suggestions = useMemo(() => buildMovementSuggestions(movements), [movements]);
  const usualDests = useMemo(() => (productId ? frequentDests(movements, productId, 4) : []), [movements, productId]);

  // Deliveries come in packs, issues are mostly loose pieces; either can be
  // switched, and the choice resets with the item or direction.
  const smallUnit = product?.packSize ? product.smallUnit : undefined;
  const [pickedUnit, setPickedUnit] = useState<string | null>(null);
  const unit = smallUnit ? (pickedUnit ?? (dir === "in" ? product!.unit : smallUnit)) : (product?.unit ?? "");
  const factor = product ? (unitFactor(unit, product) ?? 1) : 1;
  const qty = dir === "in" ? Number(fields.qty) || 0 : dests.reduce((a, d) => a + (Number(d.qty) || 0), 0);
  const counted = product ? countedFrom(count, product) : null;
  const onHand = product?.qtyNow ?? 0;
  const after = dir === "adjust" ? (counted ?? onHand) : onHand + (dir === "in" ? qty : -qty) * factor;
  const tooMuch = Boolean(product) && dir === "out" && after < 0;
  const fmt = (n: number) => (product ? formatStockQty(n, product) : String(n));
  const balance = tooMuch
    ? `Only ${fmt(onHand)} in stock`
    : dir === "adjust" || product?.packSize
      ? `On hand ${fmt(onHand)}${after !== onHand ? ` → ${fmt(after)}` : ""}`
      : `On hand ${onHand}${qty > 0 ? ` → ${after}` : ""} ${unit}`;
  const noteSuggestions = { in: suggestions.inNotes, out: suggestions.outNotes, adjust: suggestions.adjustReasons }[dir];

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
    const saved =
      dir === "adjust"
        ? `${product?.name ?? ""} ${fmt(onHand)} → ${fmt(after)} (adjusted)`
        : `${dir === "in" ? "+" : "−"}${qty} ${unit} ${product?.name ?? ""}`;
    onSaved.current = again.current ? () => onNext({ dir, productId: "", date: fields.date, saved }) : onClose;
    startTransition(() => action(data));
  }

  function pickProduct(id: string) {
    setProductId(id);
    setPickedUnit(null);
    setCount({ packs: "", loose: "" });
    const next = products.find((p) => p.id === id);
    setFields((f) => ({ ...f, provider: usualProviderId(movements, next, providerIds), price: "" }));
  }

  const blocked = pending || !product || (dir === "adjust" ? counted === null || counted === onHand : qty <= 0 || tooMuch);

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
          {dir === "adjust" && <input type="hidden" name="counted" value={counted ?? ""} />}
          {dir === "out" && (
            <input type="hidden" name="dests" value={JSON.stringify(dests.map(({ room, person, home, qty }) => ({ room, person, home, qty })))} />
          )}

          <div className="flex items-center gap-3">
            <RecordModeToggle
              value={dir}
              onChange={(mode) => {
                setDir(mode);
                setPickedUnit(null);
              }}
            />
            <button type="button" onClick={onClose} aria-label="Close" className="cursor-pointer px-1 text-[26px] leading-none text-ink-faint">
              ×
            </button>
          </div>

          {start.saved && (
            <p role="status" className="rounded-[10px] bg-sage-tint px-3 py-2 text-[13px] font-semibold text-sage">
              Saved: {start.saved}
            </p>
          )}

          <RecordItemPicker products={products} productId={productId} product={product} balance={balance} warn={tooMuch} onChange={pickProduct} />

          {product && smallUnit && dir !== "adjust" && (
            <UnitToggle units={[product.unit, smallUnit]} value={unit} hint={`1 ${product.unit} = ${product.packSize} ${smallUnit}`} onChange={setPickedUnit} />
          )}

          {dir === "in" && (
            <StockInFields
              values={fields}
              unitLabel={smallUnit ? unit : undefined}
              priceLabel={smallUnit ? `Price per ${unit} ($)` : "Unit price ($)"}
              providers={providers}
              priceSuggestions={priceSuggestionsFor(productId ? lastStockIn(movements, productId) : undefined, product, unit)}
              autoFocus={Boolean(start.productId)}
              onChange={setField}
            />
          )}
          {dir === "out" && (
            <StockOutFields
              dests={dests}
              unit={unit}
              roomOptions={roomOptions}
              usualDests={usualDests}
              receiver={fields.receiver}
              receivers={suggestions.receivers}
              onUpdate={updateDest}
              onAdd={addDest}
              onRemove={removeDest}
              onPickDest={pickDest}
              onReceiver={(v) => setField("receiver", v)}
            />
          )}
          {dir === "adjust" && product && (
            <AdjustCountFields product={product} value={count} onChange={setCount} autoFocus={Boolean(start.productId)} />
          )}

          <label>
            <span className={labelCls}>Date</span>
            <input name="date" value={fields.date} onChange={(e) => setField("date", e.target.value)} type="date" required className={fieldCls} />
          </label>
          <div>
            <label>
              <span className={labelCls}>{dir === "adjust" ? "Reason" : "Note"}</span>
              <input
                name="note"
                value={fields.note}
                onChange={(e) => setField("note", e.target.value)}
                placeholder={dir === "adjust" ? "e.g. Stocktake, damaged" : "Optional"}
                className={fieldCls}
              />
            </label>
            <SuggestionChips
              ariaLabel={dir === "adjust" ? "Common reasons" : "Recent notes"}
              items={noteSuggestions}
              current={fields.note}
              onPick={(v) => setField("note", v)}
            />
          </div>

          {state.error && (
            <p role="alert" className="rounded-[10px] border border-high/30 bg-high-tint px-[13px] py-[10px] text-[13px] font-medium text-high">
              {state.error}
            </p>
          )}

          <RecordMovementFooter
            disabled={blocked}
            pending={pending}
            saveLabel={dir === "adjust" ? "Save count" : "Save"}
            saveBg={RECORD_MODE_BG[dir]}
            onChoose={(next) => {
              again.current = next;
            }}
          />
        </form>
      </div>
    </div>
  );
}
