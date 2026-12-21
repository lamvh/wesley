"use client";

import { DestRows, type DestRow } from "@/components/portal/stock/dest-rows";
import { SuggestionChips } from "@/components/portal/stock/suggestion-chips";
import { stockFieldCls, stockLabelCls } from "@/components/portal/stock/stock-field-classes";
import { destLabel } from "@/lib/stock-suggestions";
import type { RoomDestOption } from "@/lib/stock-dest-options";
import type { MovementDest } from "@/types/domain";

// The Stock out block of the stock in/out window: the rooms it goes to (with
// the item's usual ones as quick-picks) and who collected it (the usual
// receivers as quick-picks, plus type-ahead over all recent ones).

export function StockOutFields({
  dests,
  unit,
  roomOptions,
  usualDests,
  receiver,
  receivers,
  onUpdate,
  onAdd,
  onRemove,
  onPickDest,
  onReceiver,
}: {
  dests: DestRow[];
  unit: string;
  roomOptions: RoomDestOption[];
  usualDests: MovementDest[];
  receiver: string;
  /** Usual receivers, most used first. */
  receivers: string[];
  onUpdate: (id: number, patch: Partial<DestRow>) => void;
  onAdd: () => void;
  onRemove: (id: number) => void;
  onPickDest: (dest: MovementDest) => void;
  onReceiver: (value: string) => void;
}) {
  return (
    <>
      <div>
        <DestRows dests={dests} unit={unit} roomOptions={roomOptions} onUpdate={onUpdate} onAdd={onAdd} onRemove={onRemove} />
        <SuggestionChips ariaLabel="Usually issued to" items={usualDests.map(destLabel)} onPick={(_, i) => onPickDest(usualDests[i])} />
      </div>
      <div>
        <label>
          <span className={stockLabelCls}>Received by</span>
          <input
            name="receiver"
            value={receiver}
            onChange={(e) => onReceiver(e.target.value)}
            list="stock-receivers"
            placeholder="Staff who collected"
            className={stockFieldCls}
          />
        </label>
        <datalist id="stock-receivers">
          {receivers.map((r) => (
            <option key={r} value={r} />
          ))}
        </datalist>
        <SuggestionChips ariaLabel="Usual receivers" items={receivers.slice(0, 4)} current={receiver} onPick={onReceiver} />
      </div>
    </>
  );
}
