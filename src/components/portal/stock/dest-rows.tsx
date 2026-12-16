"use client";

import { cn } from "@/lib/utils";
import { SearchSelect } from "@/components/portal/stock/search-select";
import type { RoomDestOption } from "@/lib/stock-dest-options";
import type { MovementDest } from "@/types/domain";

// Repeatable "issue to rooms" row editor for the OUT side of the
// record-movement panel: destination / qty + remove, plus a running total and
// "+ Add room". Extracted from record-movement-panel.tsx to keep that file
// under the file-size guideline.
//
// Room and resident used to be two free-text boxes. They are one picker now:
// typing "12" or "Ian" both find the same row, and picking it fills room and
// resident together - which is also why a resident can no longer be recorded
// against the wrong room. Destinations outside the register (the kitchens,
// laundry) still go in as typed text.

const smallFieldCls =
  "w-full rounded-[11px] border border-input bg-cream-2 px-3 py-[10px] text-[14px] text-ink outline-none focus:border-navy max-sm:text-[16px]";

export interface DestRow extends MovementDest {
  id: number;
  /** What the picker shows: an option's value when one was chosen, otherwise
   *  the raw typed text. Client-only - never submitted. */
  key: string;
}

export function DestRows({
  dests,
  unit,
  roomOptions,
  onUpdate,
  onAdd,
  onRemove,
}: {
  dests: DestRow[];
  unit: string;
  roomOptions: RoomDestOption[];
  onUpdate: (id: number, patch: Partial<DestRow>) => void;
  onAdd: () => void;
  onRemove: (id: number) => void;
}) {
  const total = dests.reduce((a, d) => a + (Number(d.qty) || 0), 0);

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[12.5px] font-bold text-ink-soft">Issue to (room optional) and quantity</span>
        <span className="text-[12px] font-semibold text-rust">
          {total} {unit || "units"}
        </span>
      </div>
      <div className="flex flex-col gap-2">
        {dests.map((d) => (
          <div key={d.id} className="grid grid-cols-[1fr_76px_32px] items-center gap-[7px]">
            <SearchSelect
              options={roomOptions}
              value={d.key}
              allowFreeText
              ariaLabel="Room or destination"
              placeholder="Room, resident or area"
              emptyLabel="Not in the register"
              className={smallFieldCls}
              onChange={(value, option) =>
                onUpdate(
                  d.id,
                  option
                    ? { key: value, room: option.room, person: option.person, home: option.home }
                    : { key: value, room: "", person: value, home: undefined },
                )
              }
            />
            <input
              type="number"
              inputMode="numeric"
              min="0"
              value={d.qty || ""}
              onChange={(e) => onUpdate(d.id, { qty: Number(e.target.value) || 0 })}
              placeholder="0"
              aria-label="Quantity"
              className={cn(smallFieldCls, "text-center")}
            />
            <button
              type="button"
              onClick={() => onRemove(d.id)}
              disabled={dests.length === 1}
              title="Remove row"
              className="flex size-8 items-center justify-center rounded-[9px] border border-rust/25 bg-rust-tint text-[17px] leading-none text-rust disabled:cursor-not-allowed disabled:opacity-40"
            >
              ×
            </button>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={onAdd}
        className="mt-[9px] flex items-center gap-[6px] rounded-[9px] bg-navy-tint px-[14px] py-2 text-[13px] font-semibold text-navy"
      >
        <span className="text-[16px] leading-none">+</span>Add room
      </button>
    </div>
  );
}
