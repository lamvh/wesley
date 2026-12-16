"use client";

import { useState } from "react";
import { onHandInPacks, parsePackWording } from "@/lib/stock-pack";
import type { Product } from "@/types/domain";

// Unit, optional pack size ("1 bag = 16 pcs"), on-hand and par of the item
// form. With a pack size, on-hand is entered as whole packs plus loose pieces.
// Adding one to an existing item asks what its numbers so far were counted in,
// since only the user knows; removing it goes back to counting packs.

const fieldCls =
  "w-full rounded-[11px] border border-input bg-cream-2 px-[14px] py-[10px] text-[14.5px] text-ink outline-none focus:border-navy max-sm:text-[16px]";
const labelCls = "text-[12.5px] font-bold text-ink-soft";

/** The list, plus the item's own unit when it has left the list. */
const withCurrent = (units: string[], current: string) => (current && !units.includes(current) ? [current, ...units] : units);

export function UnitAndCountFields({
  product,
  units,
  unit,
  onUnit,
  smallUnit,
  onSmallUnit,
  onManageUnits,
}: {
  product: Product | null;
  units: string[];
  /** Held by the form, which follows renames made in the units window. */
  unit: string;
  onUnit: (unit: string) => void;
  smallUnit: string;
  onSmallUnit: (unit: string) => void;
  onManageUnits: () => void;
}) {
  const [packText, setPackText] = useState(product?.packSize ? String(product.packSize) : "");
  const packSize = Number(packText) >= 2 ? Math.floor(Number(packText)) : undefined;
  const startPacks = product ? Math.floor(onHandInPacks(product)) : 0;
  const [count, setCount] = useState({
    packs: String(startPacks),
    loose: String(product ? product.qtyNow - startPacks * (product.packSize ?? 1) : 0),
  });
  const [countIn, setCountIn] = useState("");

  const hadPack = Boolean(product?.packSize);
  const adding = product !== null && !hadPack && packSize !== undefined;
  const removing = hadPack && packText.trim() === "";
  const suggestion = !hadPack && packText === "" ? parsePackWording(unit, units) : null;
  const small = smallUnit || "small units";

  // A different pack size doesn't change how many pieces are on the shelf.
  function changePack(text: string) {
    setPackText(text);
    const size = Math.floor(Number(text));
    if (product?.packSize && size >= 2) {
      setCount({ packs: String(Math.floor(product.qtyNow / size)), loose: String(product.qtyNow % size) });
    }
  }

  return (
    <>
      <div className="flex flex-col gap-[6px]">
        <div className="flex items-center justify-between">
          <label htmlFor="stock-item-unit" className={labelCls}>Unit</label>
          <button type="button" onClick={onManageUnits} className="cursor-pointer text-[12.5px] font-semibold text-navy underline underline-offset-2">
            Manage units
          </button>
        </div>
        <select id="stock-item-unit" name="unit" value={unit} onChange={(e) => onUnit(e.target.value)} className={fieldCls}>
          <option value="">No unit</option>
          {withCurrent(units, unit).map((u) => (
            <option key={u} value={u}>{u}</option>
          ))}
        </select>
      </div>

      {unit && (
        <div className="flex flex-col gap-[6px]">
          <span className={labelCls}>Pack size (optional, to issue in smaller units)</span>
          {suggestion && (
            <button
              type="button"
              onClick={() => {
                onUnit(suggestion.unit);
                onSmallUnit(suggestion.smallUnit);
                setPackText(String(suggestion.packSize));
              }}
              className="cursor-pointer self-start rounded-[9px] bg-navy-tint px-3 py-[7px] text-[13px] font-semibold text-navy"
            >
              Use 1 {suggestion.unit} = {suggestion.packSize} {suggestion.smallUnit}
            </button>
          )}
          <div className="grid grid-cols-[auto_96px_minmax(0,1fr)] items-center gap-2 text-[14px] font-semibold text-ink-soft">
            <span>1 {unit} =</span>
            <input
              name="packSize"
              type="number"
              inputMode="numeric"
              min="2"
              step="1"
              value={packText}
              onChange={(e) => changePack(e.target.value)}
              placeholder="e.g. 16"
              aria-label={`Small units in one ${unit}`}
              className={fieldCls}
            />
            <select
              name="smallUnit"
              value={smallUnit}
              onChange={(e) => onSmallUnit(e.target.value)}
              required={packText.trim() !== ""}
              aria-label="Small unit"
              className={fieldCls}
            >
              <option value="">Small unit…</option>
              {withCurrent(units, smallUnit).filter((u) => u !== unit).map((u) => (
                <option key={u} value={u}>{u}</option>
              ))}
            </select>
          </div>
        </div>
      )}

      {adding && (
        <fieldset className="rounded-[11px] border border-amber/40 bg-amber-tint px-[14px] py-3">
          <legend className="sr-only">What the current count is in</legend>
          <p className="text-[13px] font-semibold text-ink-soft">
            On hand is {product.qtyNow} now. What was counted? The item&apos;s history follows the same choice.
          </p>
          <div className="mt-2 flex flex-col gap-2 text-[14px] text-ink">
            {[
              { value: "pack", label: `${product.qtyNow} ${unit} (= ${product.qtyNow * packSize} ${small})` },
              { value: "small", label: `${product.qtyNow} ${small}` },
            ].map((o) => (
              <label key={o.value} className="flex cursor-pointer items-center gap-2">
                <input
                  type="radio"
                  name="countIn"
                  value={o.value}
                  required
                  checked={countIn === o.value}
                  onChange={() => setCountIn(o.value)}
                />
                {o.label}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {removing && (
        <p className="rounded-[11px] bg-amber-tint px-[14px] py-3 text-[13px] font-semibold text-ink-soft">
          Saving removes the pack size: this item goes back to being counted in {unit} only.
        </p>
      )}

      <div className="grid grid-cols-2 gap-4">
        {!adding && !removing && (
          <div className="flex flex-col gap-[6px]">
            <span className={labelCls}>On hand</span>
            <div className="flex items-center gap-2 text-[13.5px] font-semibold text-ink-muted">
              <input name="qty" type="number" inputMode="numeric" min="0" step="1" aria-label={packSize ? `On hand, ${unit}` : "On hand"} value={count.packs} onChange={(e) => setCount((c) => ({ ...c, packs: e.target.value }))} className={fieldCls} />
              {packSize && (
                <>
                  {unit}
                  <input name="qtyLoose" type="number" inputMode="numeric" min="0" step="1" aria-label={`On hand, loose ${small}`} value={count.loose} onChange={(e) => setCount((c) => ({ ...c, loose: e.target.value }))} className={fieldCls} />
                  {smallUnit}
                </>
              )}
            </div>
          </div>
        )}
        <label className="flex flex-col gap-[6px]">
          <span className={labelCls}>Par level{packSize ? ` (${unit})` : ""}</span>
          <input name="par" type="number" inputMode="numeric" min="0" defaultValue={product?.par ?? 0} className={fieldCls} />
        </label>
      </div>
    </>
  );
}
