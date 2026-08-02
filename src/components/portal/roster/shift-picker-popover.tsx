"use client";

import { useState } from "react";
import type { ShiftType, ShiftUsage } from "@/types/domain";
import type { RosterPickerGroup } from "@/lib/roster-grouping";
import { cn } from "@/lib/utils";

/** Popover width. Lives here rather than in RosterCell because the cell only
 *  needs it to anchor this box - if the box changes width, the anchor maths
 *  must change with it. */
export const POPOVER_W = 252;

/** Most shortcut rows to show. Past ~4 the section stops being a shortcut and
 *  just repeats the list underneath it. */
const MAX_SUGGESTIONS = 4;

/** Longest note, matching the server action's own cap. */
const NOTE_MAX = 200;

// One selectable shift row in the picker. `on` = already assigned to this cell.
// `count` renders the "×N" tally, set only in the suggestions section.
function ShiftOption({
  d,
  on,
  count,
  showTime,
  onClick,
}: {
  d: ShiftType;
  on: boolean;
  count?: number;
  showTime: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={on ? { borderColor: d.border, background: d.tint } : undefined}
      className={cn(
        "mb-[5px] flex w-full items-center gap-[9px] rounded-[9px] border px-[9px] py-[7px] text-left",
        on ? "" : "border-line-divider bg-cream-2",
      )}
    >
      <span style={{ background: d.color }} className="size-[10px] shrink-0 rounded-[3px]" />
      <span className="min-w-0 flex-1">
        <span className="block text-[12.5px] font-bold text-ink">
          {d.code}
          {showTime && <span className="font-medium text-ink-faint"> · {d.time}</span>}
        </span>
      </span>
      {count !== undefined && (
        <span
          title={`Đã xếp ${count} lần trong 8 tuần trước`}
          className="shrink-0 text-[11px] font-bold tabular-nums text-ink-faint"
        >
          ×{count}
        </span>
      )}
      {on && <span className="text-[14px] font-extrabold text-sage">✓</span>}
    </button>
  );
}

/** A footer action row - visually distinct from the shift options above it so
 *  "+ Ca mới" / "Ghi chú" don't read as another shift to assign. */
function ActionRow({
  label,
  hint,
  disabled,
  onClick,
}: {
  label: string;
  hint?: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={hint}
      className="mb-[5px] flex w-full items-center gap-[7px] rounded-[9px] border border-dashed border-line-strong px-[9px] py-[7px] text-left text-[12px] font-semibold text-ink-soft last:mb-0 hover:bg-cream disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-transparent"
    >
      {label}
    </button>
  );
}

// Note mode: one input per shift assigned in this cell, because the note belongs
// to that ONE shift and not to the day - two shifts on the same day can carry
// different notes, or only one of them a note at all.
//
// Saves on blur rather than per keystroke: unlike the shift toggles, which are
// single discrete clicks, a note is typed, and a write per character would
// hammer the action for one final value.
function NotePanel({
  rows,
  notes,
  onNote,
  onBack,
}: {
  rows: ShiftType[];
  notes: Record<string, string>;
  onNote: (shiftId: string, note: string) => void;
  onBack: () => void;
}) {
  return (
    <div className="max-h-[46vh] overflow-y-auto">
      <div className="mb-[7px] flex items-center justify-between gap-2">
        <span className="text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-faint">
          Ghi chú
        </span>
        <button
          type="button"
          onClick={onBack}
          className="text-[11.5px] font-semibold text-ink-nav"
        >
          ‹ Chọn ca
        </button>
      </div>
      {rows.map((d) => (
        <div key={d.id} className="mb-[8px]">
          <div
            style={{ borderColor: d.border, background: d.tint, color: d.color }}
            className="mb-[4px] flex items-center gap-[7px] rounded-[7px] border px-[7px] py-[4px] text-[11.5px] font-bold"
          >
            <span style={{ background: d.color }} className="size-[9px] shrink-0 rounded-[3px]" />
            <span className="truncate">{d.code}</span>
          </div>
          <input
            type="text"
            autoFocus={d.id === rows[0]?.id}
            maxLength={NOTE_MAX}
            defaultValue={notes[d.id] ?? ""}
            onBlur={(e) => {
              const next = e.target.value.trim();
              // Only write when it actually changed - opening the panel and
              // tabbing through shouldn't queue a save per input.
              if (next !== (notes[d.id] ?? "")) onNote(d.id, next);
            }}
            placeholder="Ghi chú riêng cho ca này…"
            className="w-full rounded-[8px] border border-line-soft bg-cream-2 px-[9px] py-[6px] text-[12px] text-ink outline-none focus:border-navy"
          />
        </div>
      ))}
    </div>
  );
}

interface ShiftPickerPopoverProps {
  cellKey: string;
  ids: string[];
  defs: Record<string, ShiftType>;
  pickerDefs: RosterPickerGroup[];
  /** This staffer's shifts from earlier weeks, most-assigned first. */
  usage: ShiftUsage[];
  showTimes: boolean;
  staffName: string;
  dayLabel: string;
  /** shiftId -> note, for the shifts assigned in THIS cell only. */
  notes: Record<string, string>;
  onToggle: (key: string, id: string) => void;
  onClear: (key: string) => void;
  onNote: (key: string, shiftId: string, note: string) => void;
  onAddShift: () => void;
}

// The cell's shift picker: a compact dropdown listing the shifts this staffer
// can be given, grouped Group → Role → shift, with two footer actions -
// "+ Ca mới" (opens the create-template modal, the only popup in this flow) and
// "Ghi chú" (swaps the list for per-shift note inputs, in the same box).
//
// Positioning is RosterCell's job; this component only renders the box.
export function ShiftPickerPopover({
  cellKey,
  ids,
  defs,
  pickerDefs,
  usage,
  showTimes,
  staffName,
  dayLabel,
  notes,
  onToggle,
  onClear,
  onNote,
  onAddShift,
}: ShiftPickerPopoverProps) {
  const [noteMode, setNoteMode] = useState(false);

  // Shifts already assigned in THIS cell but not offered by the role-filtered
  // picker (e.g. the staffer's role changed after the shift was assigned) still
  // need to appear so they stay visible and can be removed.
  const shownIds = new Set<string>();
  for (const g of pickerDefs) for (const rl of g.roles) for (const s of rl.shifts) shownIds.add(s.id);
  const extras = ids
    .map((id) => defs[id])
    .filter((d): d is ShiftType => !!d && !shownIds.has(d.id));

  // Notes annotate an assignment, so only the shifts actually in this cell can
  // carry one - `defs` order follows `ids`, i.e. the order they were added.
  const assigned = ids.map((id) => defs[id]).filter((d): d is ShiftType => !!d);

  // "Thường làm": this staffer's most-assigned shifts from earlier weeks, lifted
  // to the top so the common case doesn't mean walking the Group → Role → shift
  // tree. Restricted to what the picker actually offers - a shift they used to
  // work before changing role is history, not a valid suggestion - and to shifts
  // not already in this cell, since the section is about what to add.
  const suggestions = usage
    .filter((u) => shownIds.has(u.shiftId) && !ids.includes(u.shiftId))
    .slice(0, MAX_SUGGESTIONS)
    .map((u) => ({ d: defs[u.shiftId], count: u.count }))
    .filter((s): s is { d: ShiftType; count: number } => !!s.d);

  return (
    <>
      <div className="mb-[9px] flex items-center justify-between">
        <div className="text-[12.5px] font-bold leading-[1.2] text-ink">
          {staffName}
          <div className="text-[11px] font-medium text-ink-faint">{dayLabel}</div>
        </div>
        <button
          type="button"
          onClick={() => onClear(cellKey)}
          className="px-1 py-[2px] text-[11.5px] font-semibold text-rust"
        >
          Day off
        </button>
      </div>

      {noteMode ? (
        <NotePanel
          rows={assigned}
          notes={notes}
          onNote={(shiftId, note) => onNote(cellKey, shiftId, note)}
          onBack={() => setNoteMode(false)}
        />
      ) : (
        <>
          {/* Shift options grouped Group -> Role -> shift: a role-group header,
              its roles as sub-headers, then each role's shifts (see
              rosterPickersFor). */}
          <div className="max-h-[46vh] overflow-y-auto">
            {pickerDefs.length === 0 && extras.length === 0 && (
              <div className="py-2 text-center text-[11.5px] text-ink-faint">
                No shifts available
              </div>
            )}
            {suggestions.length > 0 && (
              <div className="mb-[10px] border-b border-line-divider pb-[8px]">
                <div className="mb-[5px] flex items-baseline justify-between gap-2">
                  <span className="text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-faint">
                    Thường làm
                  </span>
                  <span className="text-[9.5px] font-medium text-ink-faint">8 tuần qua</span>
                </div>
                {suggestions.map(({ d, count }) => (
                  <ShiftOption
                    key={d.id}
                    d={d}
                    on={false}
                    count={count}
                    showTime={showTimes}
                    onClick={() => onToggle(cellKey, d.id)}
                  />
                ))}
              </div>
            )}
            {pickerDefs.map((group) => (
              <div key={group.key} className="mb-[10px]">
                <div className="mb-[5px] text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-faint">
                  {group.label}
                </div>
                {group.roles.map((rl) => (
                  <div key={rl.role || "__none"} className="mb-[6px]">
                    {rl.label && (
                      <div className="mb-[4px] pl-[1px] text-[11px] font-semibold text-ink-soft">
                        {rl.label}
                      </div>
                    )}
                    {rl.shifts.map((d) => (
                      <ShiftOption
                        key={d.id}
                        d={d}
                        on={ids.includes(d.id)}
                        showTime={showTimes}
                        onClick={() => onToggle(cellKey, d.id)}
                      />
                    ))}
                  </div>
                ))}
              </div>
            ))}
            {/* Assigned in this cell but outside the role-filtered options (e.g.
                role changed after assigning) - shown so it can be removed. */}
            {extras.length > 0 && (
              <div className="mb-[10px]">
                <div className="mb-[5px] text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-faint">
                  Assigned · other roles
                </div>
                {extras.map((d) => (
                  <ShiftOption
                    key={d.id}
                    d={d}
                    on
                    showTime={showTimes}
                    onClick={() => onToggle(cellKey, d.id)}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Outside the scroll area on purpose: both actions must be reachable
              without scrolling a long shift list to the bottom. */}
          <div className="mt-[7px] border-t border-line-divider pt-[7px]">
            <ActionRow label="+ Ca mới" hint="Tạo mẫu ca mới rồi xếp vào ô này" onClick={onAddShift} />
            <ActionRow
              label="✎ Ghi chú"
              hint={
                assigned.length
                  ? "Ghi chú riêng cho từng ca đã xếp trong ô này"
                  : "Xếp một ca vào ô này trước đã — ghi chú gắn với ca, không phải với ngày"
              }
              disabled={assigned.length === 0}
              onClick={() => setNoteMode(true)}
            />
          </div>
        </>
      )}
    </>
  );
}
