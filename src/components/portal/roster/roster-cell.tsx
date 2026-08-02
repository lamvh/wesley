"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
// createPortal is only reached when the picker is open - a client-only state
// that is always false during SSR - so document is never touched on the server.
import { createPortal } from "react-dom";
import type { ShiftType, ShiftUsage } from "@/types/domain";
import type { RosterPickerGroup } from "@/lib/roster-grouping";
import {
  POPOVER_W,
  ShiftPickerPopover,
} from "@/components/portal/roster/shift-picker-popover";
import { cn } from "@/lib/utils";

interface RosterCellProps {
  cellKey: string;
  colIndex: number;
  ids: string[];
  defs: Record<string, ShiftType>;
  pickerDefs: RosterPickerGroup[];
  /** This staffer's shifts from earlier weeks, most-assigned first. */
  usage: ShiftUsage[];
  /** Render each shift's time line. Off when the times are already part of the
   *  shift names, which would otherwise print them twice. */
  showTimes: boolean;
  /** Type of an APPROVED leave request covering this day, if any. Undefined
   *  means the staffer is available. */
  leaveType?: string;
  /** shiftId -> note, for the shifts assigned in THIS cell only. */
  notes: Record<string, string>;
  /** Shift type currently hovered anywhere in the grid, or null. Every chip of
   *  another type fades out, so one shift's whole week reads at a glance. */
  hoverShift: string | null;
  onHoverShift: (shiftId: string | null) => void;
  staffName: string;
  dayLabel: string;
  isOpen: boolean;
  onOpen: (key: string) => void;
  onClose: () => void;
  onToggle: (key: string, id: string) => void;
  onClear: (key: string) => void;
  onNote: (key: string, shiftId: string, note: string) => void;
  /** Open the "add shift template" modal from inside the picker, for when the
   *  shift being rostered doesn't exist as a template yet. */
  onAddShift: () => void;
}

// One staff × day cell: shift chips (or a faint "+"), plus a popover shift
// picker when open. The picker is portalled to the body with fixed positioning
// so it is never clipped by the roster's scroll container (which keeps the
// weekday/group headers sticky). Chip/swatch colors are per-type DATA.
export function RosterCell({
  cellKey,
  colIndex,
  ids,
  defs,
  pickerDefs,
  usage,
  showTimes,
  leaveType,
  notes,
  hoverShift,
  onHoverShift,
  staffName,
  dayLabel,
  isOpen,
  onOpen,
  onClose,
  onToggle,
  onClear,
  onNote,
  onAddShift,
}: RosterCellProps) {
  const tdRef = useRef<HTMLTableCellElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  const flipRight = colIndex >= 4;

  // Anchor the fixed popover to the cell each time it opens, clamped to the
  // viewport so it never overflows an edge.
  useLayoutEffect(() => {
    if (!isOpen || !tdRef.current) {
      setPos(null);
      return;
    }
    const r = tdRef.current.getBoundingClientRect();
    const left = flipRight ? r.right - POPOVER_W : r.left + 4;
    const clampedLeft = Math.max(8, Math.min(left, window.innerWidth - POPOVER_W - 8));
    setPos({ top: r.bottom + 4, left: clampedLeft });
  }, [isOpen, flipRight]);

  // The popover's height depends on how many shift options it renders, so it
  // can only be measured after mount. Re-clamp top against its real height so
  // a long list never runs past the viewport bottom instead of just the
  // inner list's own max-h scroll area.
  useLayoutEffect(() => {
    if (!isOpen || !pos || !popoverRef.current) return;
    const height = popoverRef.current.getBoundingClientRect().height;
    const maxTop = window.innerHeight - height - 8;
    const clampedTop = Math.max(8, Math.min(pos.top, maxTop));
    if (clampedTop !== pos.top) {
      popoverRef.current.style.top = `${clampedTop}px`;
    }
  }, [isOpen, pos]);

  // A fixed popover detaches from its anchor on scroll/resize - close it so it
  // never lingers in the wrong place. Scrolls inside the popover's own shift
  // list must not close it, so ignore scroll events originating within it.
  useEffect(() => {
    if (!isOpen) return;
    const close = () => onClose();
    const onScroll = (e: Event) => {
      if (popoverRef.current?.contains(e.target as Node)) return;
      onClose();
    };
    window.addEventListener("resize", close);
    document.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("resize", close);
      document.removeEventListener("scroll", onScroll, true);
    };
  }, [isOpen, onClose]);

  return (
    <td
      ref={tdRef}
      onClick={() => onOpen(cellKey)}
      className={cn(
        "relative cursor-pointer border-l border-line-divider p-[7px] align-top",
        isOpen ? "bg-cream" : "bg-transparent",
      )}
      style={{ minHeight: "58px" }}
    >
      {ids.map((id) => {
        const d = defs[id];
        // Skip assignments whose shift type no longer exists (e.g. a template
        // that was deleted) rather than crashing on an undefined def.
        if (!d) return null;
        const note = notes[id];
        // Hovering any chip fades every chip of a DIFFERENT shift type across
        // the whole grid, so this shift's week - which days are still unfilled,
        // and who is on it - reads without hunting cell by cell.
        const dimmed = hoverShift !== null && hoverShift !== id;
        return (
          <div
            key={id}
            onMouseEnter={() => onHoverShift(id)}
            onMouseLeave={() => onHoverShift(null)}
            style={{ borderColor: d.border, background: d.tint, color: d.color }}
            className={cn(
              "mb-[3px] block w-full rounded-[7px] border px-[7px] py-1 text-left text-[11.5px] font-bold leading-[1.25] transition-opacity duration-150",
              dimmed && "opacity-15",
            )}
          >
            {d.code}
            {showTimes && (
              <div className="text-[10px] font-medium opacity-85">{d.time}</div>
            )}
            {/* This assignment's own note. Not clamped to one line: a note is
                there to be read, and the grid rows are already variable-height
                (a cell can hold two shifts). `title` covers a long one. */}
            {note && (
              <div
                title={note}
                className="mt-[2px] border-t border-current/25 pt-[2px] text-[9.5px] font-medium italic leading-[1.3] opacity-90"
              >
                {note}
              </div>
            )}
          </div>
        );
      })}

      {/* Approved leave. Sits above any shifts rather than replacing them: a
          shift assigned on a day off is a real clash the scheduler needs to see,
          so it is called out instead of hidden. */}
      {leaveType && (
        <div
          title={
            ids.length
              ? `${leaveType} đã duyệt — nhưng vẫn còn ${ids.length} ca được xếp cho ngày này`
              : `${leaveType} đã duyệt`
          }
          className={cn(
            "mb-[3px] flex w-full items-center gap-[5px] rounded-[7px] border border-dashed px-[6px] py-[3px] text-[10.5px] font-bold uppercase tracking-[0.3px]",
            ids.length
              ? "border-rust bg-rust-tint text-rust"
              : "border-amber bg-amber-tint text-amber",
          )}
        >
          <span className="truncate">{leaveType}</span>
          {ids.length > 0 && <span className="ml-auto shrink-0">⚠</span>}
        </div>
      )}

      {ids.length === 0 && !leaveType && (
        <div className="text-center text-[16px] font-normal leading-[44px] text-line-strong">
          +
        </div>
      )}

      {isOpen && pos &&
        createPortal(
          <>
            <button
              type="button"
              aria-label="Close shift picker"
              onClick={(e) => {
                e.stopPropagation();
                onClose();
              }}
              className="fixed inset-0 z-[55] cursor-default"
            />
            <div
              ref={popoverRef}
              onClick={(e) => e.stopPropagation()}
              style={{ top: pos.top, left: pos.left, width: POPOVER_W }}
              className="fixed z-[60] rounded-[13px] border border-field bg-cream-2 p-[11px] shadow-[0_18px_44px_-14px_rgba(30,28,20,0.42)]"
            >
              <ShiftPickerPopover
                cellKey={cellKey}
                ids={ids}
                defs={defs}
                pickerDefs={pickerDefs}
                usage={usage}
                showTimes={showTimes}
                staffName={staffName}
                dayLabel={dayLabel}
                notes={notes}
                onToggle={onToggle}
                onClear={onClear}
                onNote={onNote}
                onAddShift={onAddShift}
              />
            </div>
          </>,
          document.body,
        )}
    </td>
  );
}
