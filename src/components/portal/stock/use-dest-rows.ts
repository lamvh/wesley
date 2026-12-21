"use client";

import { useRef, useState } from "react";
import type { DestRow } from "@/components/portal/stock/dest-rows";
import { destLabel } from "@/lib/stock-suggestions";
import type { RoomDestOption } from "@/lib/stock-dest-options";
import type { MovementDest } from "@/types/domain";

// State for the stock-out "issue to" rows: edit, add, remove, and fill a row
// from one of the item's usual destinations.
export function useDestRows(roomOptions: RoomDestOption[]) {
  // Row ids are only for React keys (add/remove stability) - start at 1
  // since the initial row below is hardcoded as id 0.
  const rowId = useRef(1);
  const [dests, setDests] = useState<DestRow[]>([{ id: 0, key: "", room: "", person: "", qty: 0 }]);

  function updateDest(id: number, patch: Partial<DestRow>) {
    setDests((rows) => rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }
  function addDest() {
    setDests((rows) => [...rows, { id: rowId.current++, key: "", room: "", person: "", qty: 0 }]);
  }
  function removeDest(id: number) {
    setDests((rows) => (rows.length > 1 ? rows.filter((r) => r.id !== id) : rows));
  }
  /** Fills the first empty row, or adds one. Matched back to the register so
   *  the picker shows it as chosen; a place no longer listed goes in as text. */
  function pickDest(d: MovementDest) {
    const o = roomOptions.find((r) => r.room === d.room && r.person === d.person && (r.home ?? "") === (d.home ?? ""));
    const patch = o
      ? { key: o.value, room: o.room, person: o.person, home: o.home }
      : { key: destLabel(d), room: d.room, person: d.person, home: d.home };
    setDests((rows) => {
      const empty = rows.find((r) => !r.key);
      return empty
        ? rows.map((r) => (r.id === empty.id ? { ...r, ...patch } : r))
        : [...rows, { id: rowId.current++, qty: 0, ...patch }];
    });
  }

  return { dests, updateDest, addDest, removeDest, pickDest };
}
