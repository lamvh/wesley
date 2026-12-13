"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { RosterGrid } from "@/components/portal/roster/roster-grid";
import { DutyRosterModal } from "@/components/portal/roster/duty-roster-modal";
import { DutyRosterPreview } from "@/components/portal/roster/duty-roster-preview";
import {
  RosterImportModal,
  type RosterImportApplied,
} from "@/components/portal/roster/roster-import-modal";
import { StaffForm } from "@/components/portal/staff/staff-form";
import { ShiftTemplateForm } from "@/components/portal/staff/shift-template-form";
import {
  dailyTotals,
  rosterWeekTitle,
  shiftWeek,
  totalShifts,
} from "@/lib/mock-data";
import {
  clearOnCallDay,
  clearRosterCell,
  copyPreviousWeek,
  setOnCallDay,
  setRosterShiftNote,
  toggleRosterShift,
} from "@/lib/actions/roster";
import {
  groupStaffForRoster,
  rosterPickersFor,
  shiftRequirementByBand,
} from "@/lib/roster-grouping";
import { staffDisplayName } from "@/lib/staff-display";
import { cn } from "@/lib/utils";
import { usePersistedToggle } from "@/lib/use-persisted-toggle";
import {
  DUTY_DEFAULTS,
  buildDutySheets,
  dutyDayOptions,
  dutySheetTitle,
} from "@/lib/duty-roster";
import type {
  DutyForm,
  RoleDef,
  RoleGroup,
  RosterDay,
  RosterGrid as RosterGridState,
  RosterNotes,
  ShiftType,
  ShiftUsageByStaff,
  StaffRecord,
} from "@/types/domain";
import { rosterCellKey, rosterNoteKey } from "@/types/domain";

/** Where the show-times preference is kept, so it survives the remount that
 *  every week change triggers. */
const SHOW_TIMES_KEY = "wesley.roster.showTimes";

/** Status line after a successful copy. The two halves are counted separately -
 *  a week can gain on-call days without gaining a single shift (and the other
 *  way round), and lumping them together would hide which one actually moved. */
function copiedNote(shifts: number, onCallDays: number, staffId?: string): string {
  const parts: string[] = [];
  if (shifts) parts.push(`${shifts} ca`);
  if (onCallDays) parts.push(`${onCallDays} ngày on-call`);
  return `Đã chép ${parts.join(" + ")} từ tuần trước${staffId ? " cho nhân viên này" : ""}.`;
}

interface RosterViewProps {
  staff: StaffRecord[];
  days: RosterDay[];
  initialGrid: RosterGridState;
  /** per-assignment notes for the visible week, keyed by `rosterNoteKey`. */
  initialNotes: RosterNotes;
  shiftTypes: ShiftType[];
  roles: RoleDef[];
  groups: RoleGroup[];
  weekStartISO: string;
  /** on-call staff id per date ISO, persisted for the visible week. */
  initialOnCallByDay: Record<string, string>;
  /** per-staff shift counts over the weeks before this one, backing the
   *  "Thường làm" shortcut in the picker. */
  shiftUsage: ShiftUsageByStaff;
  /** approved leave for the visible week, keyed `${staffId}::${dateISO}` →
   *  leave type, so the grid can mark days someone is away. */
  leaveByDay: Record<string, string>;
  /** open the duty-roster print preview on mount (roster?duty=1 deep-link). */
  initialDutyPreview?: boolean;
}

// Weekly roster scheduler: real staff × 7-day grid with an assignable shift
// picker per cell. Cell keys are `${staffId}::${dateISO}`. Assignments auto-save
// to Supabase on every toggle (optimistic local update + server action), and the
// visible week is navigated via ?week= so persisted data reloads per week.
export function RosterView({
  staff,
  days,
  initialGrid,
  initialNotes,
  shiftTypes,
  roles,
  groups,
  weekStartISO,
  initialOnCallByDay,
  shiftUsage,
  leaveByDay,
  initialDutyPreview = false,
}: RosterViewProps) {
  const router = useRouter();
  const [grid, setGrid] = useState<RosterGridState>(initialGrid);
  // Seeded state like `grid`, and for the same reason: the view only remounts on
  // a week change, so a note has to be kept locally to survive the revalidation
  // its own save triggers.
  const [notes, setNotes] = useState<RosterNotes>(initialNotes);
  const [openCell, setOpenCell] = useState<string | null>(null);
  const [published, setPublished] = useState(false);
  const [copyNote, setCopyNote] = useState<string | null>(null);
  // Staff record whose detail form is open, or null when closed. Mounted only
  // while set - StaffForm derives all its state at mount, so switching target
  // means remounting (same idiom the Staff screen uses).
  const [editStaff, setEditStaff] = useState<StaffRecord | null>(null);

  // Role to seed the "add shift template" modal with, or null when it is closed.
  // Held as the role (not a boolean) so the modal opens on the role of whoever's
  // cell it was launched from - "" is a valid open state, just unseeded.
  const [addShiftRole, setAddShiftRole] = useState<string | null>(null);

  // Full-window mode: the roster covers the portal chrome (sidebar + topbar) so
  // a long staff list is read without the shell eating a third of the screen.
  // A fixed overlay rather than the Fullscreen API - it needs no permission, it
  // can't be refused by the browser, and Esc stays ours to handle.
  const [fullscreen, setFullscreen] = useState(false);

  // Most shift templates are named after their own hours ("6:45 - 15:15",
  // "TL: 16:15 - 22:45"), so the chip's time line just repeats the name. Off by
  // default for that reason; a handful do carry a real name ("Chef", "Night",
  // "Morning + Stock") and this brings their hours back. Persisted because
  // RosterView is keyed on the week and remounts every time it changes.
  const [showTimes, toggleTimes] = usePersistedToggle(SHOW_TIMES_KEY, false);
  const [isPending, startTransition] = useTransition();

  // On-call carer per day (keyed by day ISO, value = staff id). The picker
  // offers nurses first, then HCAs. Auto-saves to Supabase on every change,
  // mirroring the shift-cell grid's optimistic-update + server-action pattern.
  const [onCallByDay, setOnCallByDay] = useState<Record<string, string>>(initialOnCallByDay);
  const setOnCall = (dateISO: string, value: string) => {
    setOnCallByDay((prev) => {
      const next = { ...prev };
      if (value) next[dateISO] = value;
      else delete next[dateISO];
      return next;
    });
    startTransition(() => {
      void (value ? setOnCallDay(dateISO, value) : clearOnCallDay(dateISO));
    });
  };

  // "Export duty roster" flow: config modal -> full-screen A4 print preview.
  const [dutyOpen, setDutyOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [dutyPreview, setDutyPreview] = useState(initialDutyPreview);
  const [dutyForm, setDutyForm] = useState<DutyForm>({ ...DUTY_DEFAULTS });
  const patchDuty = (patch: Partial<DutyForm>) => setDutyForm((prev) => ({ ...prev, ...patch }));

  // Esc unwinds one layer at a time, innermost first: the open cell picker, then
  // full-screen mode. While a modal is up it does nothing here - that surface
  // owns the key, and yanking full screen out from under it would be a surprise.
  // Re-bound every render on purpose: the handler reads five pieces of state,
  // and a stale closure would unwind the wrong layer.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (dutyOpen || dutyPreview || editStaff || addShiftRole !== null) return;
      if (openCell) setOpenCell(null);
      else if (fullscreen) setFullscreen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Picker vocabulary is the real shift templates. `defs` indexes them by id for
  // the grid cells; the per-cell picker consumes `shiftTypes` via rosterPickersFor.
  const defs = Object.fromEntries(shiftTypes.map((s) => [s.id, s]));

  // Staff are banded into their role group (Nurses & HCAs → Care Takers → …)
  // so the roster reads by role, not a flat alphabetical list.
  const bands = groupStaffForRoster(staff, roles, groups);

  // Shift slots each band has to cover per day, so the grid can flag a day that
  // is short. Derived from the templates' own `req`, not a separate setting.
  const bandRequired = shiftRequirementByBand(roles, shiftTypes);

  // On-call options follow the band order, so nurses & HCAs surface first.
  const onCallOptions = bands.flatMap((b) =>
    b.staff.map((s) => ({ value: s.id, label: staffDisplayName(s) })),
  );

  // Per-staff shift picker: a flat list of shifts filtered to the staffer's own
  // role group, in canonical order (see rosterPickersFor).
  const pickers = rosterPickersFor(staff, roles, shiftTypes, groups);

  const totals = dailyTotals(
    staff.map((s) => s.id),
    days,
    grid,
  );
  const total = totalShifts(grid);
  const weekTitle = rosterWeekTitle(days);

  // Resolve on-call staff id -> name for the print sheet (onCallOptions' label).
  const onCallNames = Object.fromEntries(onCallOptions.map((o) => [o.value, o.label]));
  const onCallNameByDay = Object.fromEntries(
    Object.entries(onCallByDay).map(([iso, staffId]) => [iso, onCallNames[staffId] ?? ""]),
  );

  // Duty sheets rebuild whenever the grid, on-call, or export config changes.
  const dutySheets = useMemo(
    () => buildDutySheets(bands, days, grid, shiftTypes, roles, groups, dutyForm, onCallNameByDay),
    [bands, days, grid, shiftTypes, roles, groups, dutyForm, onCallNameByDay],
  );
  const dutyTitle = dutySheetTitle(days, dutyForm);
  const dayOptions = dutyDayOptions(days);

  const openRosterCell = (key: string) =>
    setOpenCell((prev) => (prev === key ? null : key));

  const gotoWeek = (delta: number) =>
    router.push(`/portal/roster?week=${shiftWeek(weekStartISO, delta)}`);

  // key is `${staffId}::${dateISO}` - split back out for the server action.
  const cellParts = (key: string) => {
    const i = key.indexOf("::");
    return { staffId: key.slice(0, i), dateISO: key.slice(i + 2) };
  };

  // A note annotates one assignment, so dropping the assignment drops the note
  // with it - the DB row carries both, and `delete` here keeps local state from
  // resurrecting an old note when the same shift is added back.
  const forgetNotes = (staffId: string, dateISO: string, shiftIds: string[]) => {
    if (!shiftIds.length) return;
    setNotes((prev) => {
      const next = { ...prev };
      for (const id of shiftIds) delete next[rosterNoteKey(staffId, dateISO, id)];
      return next;
    });
  };

  const setNote = (key: string, shiftId: string, note: string) => {
    const { staffId, dateISO } = cellParts(key);
    const noteKey = rosterNoteKey(staffId, dateISO, shiftId);
    setNotes((prev) => {
      const next = { ...prev };
      if (note) next[noteKey] = note;
      else delete next[noteKey];
      return next;
    });
    startTransition(() => {
      void setRosterShiftNote(staffId, dateISO, shiftId, note);
    });
  };

  const toggleShift = (key: string, shiftId: string) => {
    const removing = (grid[key] ?? []).includes(shiftId);
    setGrid((prev) => {
      const next = { ...prev };
      const ids = [...(next[key] ?? [])];
      const i = ids.indexOf(shiftId);
      if (i >= 0) ids.splice(i, 1);
      else ids.push(shiftId);
      if (ids.length === 0) delete next[key];
      else next[key] = ids;
      return next;
    });
    // Close on pick: a cell holds one shift in ~98% of cases, so staying open
    // just means an extra click to dismiss. Stacking a second shift means
    // reopening the cell, which is the rarer path.
    setOpenCell(null);
    const { staffId, dateISO } = cellParts(key);
    if (removing) forgetNotes(staffId, dateISO, [shiftId]);
    startTransition(() => {
      void toggleRosterShift(staffId, dateISO, shiftId);
    });
  };

  // Pull last week's assignments forward - shifts *and* the On call row, for the
  // whole grid or one staffer's row when `staffId` is given. The action returns
  // only what it actually added (existing shifts and already-assigned on-call
  // days are never touched), so merging its result is enough and no refetch is
  // needed. router.refresh() wouldn't help here anyway: `grid` is seeded state
  // and the view only remounts when the week changes.
  const copyWeek = (staffId?: string) => {
    setCopyNote(null);
    startTransition(async () => {
      const res = await copyPreviousWeek(weekStartISO, staffId);
      if (res.added.length) {
        setGrid((prev) => {
          const next = { ...prev };
          for (const a of res.added) {
            const key = rosterCellKey(a.staffId, a.dateISO);
            const ids = next[key] ?? [];
            if (!ids.includes(a.shiftId)) next[key] = [...ids, a.shiftId];
          }
          return next;
        });
      }
      if (res.onCallAdded.length) {
        setOnCallByDay((prev) => {
          const next = { ...prev };
          // Only days the server actually filled in come back, but guard anyway:
          // a day already showing someone must keep them.
          for (const a of res.onCallAdded) if (!next[a.dateISO]) next[a.dateISO] = a.staffId;
          return next;
        });
      }
      setCopyNote(res.message ?? copiedNote(res.added.length, res.onCallAdded.length, staffId));
    });
  };

  // Fold a finished image import into the grid the view is already holding.
  // `grid`/`notes` only ever contain the visible week, so "replace" starts from
  // empty rather than filtering by date. On-call days the import read overwrite
  // what was there (the write upserted them), unlike the shift merge, which
  // only adds shifts the cell is missing.
  const applyImportLocally = ({ rows, onCall, replace }: RosterImportApplied) => {
    setGrid((prev) => {
      const next: RosterGridState = replace ? {} : { ...prev };
      for (const r of rows) {
        const key = rosterCellKey(r.staffId, r.dateISO);
        const cell = next[key] ?? [];
        if (!cell.includes(r.shiftId)) next[key] = [...cell, r.shiftId];
      }
      return next;
    });
    setNotes((prev) => {
      const next = replace ? {} : { ...prev };
      for (const r of rows) {
        if (r.note) next[rosterNoteKey(r.staffId, r.dateISO, r.shiftId)] = r.note;
      }
      return next;
    });
    setOnCallByDay((prev) => {
      const next = replace ? {} : { ...prev };
      for (const o of onCall) next[o.dateISO] = o.staffId;
      return next;
    });
  };

  const clearCell = (key: string) => {
    const cleared = grid[key] ?? [];
    setGrid((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setOpenCell(null);
    const { staffId, dateISO } = cellParts(key);
    forgetNotes(staffId, dateISO, cleared);
    startTransition(() => {
      void clearRosterCell(staffId, dateISO);
    });
  };

  return (
    <div
      className={cn(
        // Full width, no 1180px cap: the grid is 7 day columns plus a staff
        // column, so on a wide screen the cap only made the cells narrower.
        "w-full",
        // z-45 sits above the portal chrome (topbar 20, mobile tab bar 30/40)
        // but below the cell picker (55/60) and the modals (200/400), which
        // must still open on top of the overlay.
        fullscreen && "fixed inset-0 z-[45] flex flex-col overflow-hidden bg-cream p-5 max-[860px]:p-3",
      )}
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-[32px] font-medium text-ink">
            Roster & shifts
          </h1>
          <p className="mt-[5px] text-[15px] text-ink-muted">
            {weekTitle} · {staff.length} staff · {total} shifts assigned
          </p>
          {copyNote && (
            <p role="status" className="mt-[6px] text-[13px] font-medium text-ink-nav">
              {copyNote}
            </p>
          )}
        </div>
        {/* One row on every width: on phones it scrolls sideways (tab-track)
            instead of stretching the page past the viewport. */}
        <div className="tab-track flex items-center gap-[10px] py-[2px] max-[860px]:w-full">
          <div className="flex overflow-hidden rounded-[11px] border border-line-soft">
            <button
              type="button"
              aria-label="Previous week"
              onClick={() => gotoWeek(-1)}
              className="border-r border-line-soft bg-cream-2 px-[13px] py-2 text-[16px] font-semibold text-ink-nav hover:bg-cream"
            >
              ‹
            </button>
            <button
              type="button"
              aria-label="Next week"
              onClick={() => gotoWeek(1)}
              className="bg-cream-2 px-[13px] py-2 text-[16px] font-semibold text-ink-nav hover:bg-cream"
            >
              ›
            </button>
          </div>
          <Button
            variant="outline"
            onClick={toggleTimes}
            aria-pressed={showTimes}
            title={
              showTimes
                ? "Ẩn dòng giờ trên chip ca (đa số tên ca đã có sẵn giờ)"
                : "Hiện dòng giờ trên chip ca"
            }
            className="h-auto rounded-[11px] border-line-soft bg-cream-2 px-[15px] py-[9px] text-[14px] font-semibold text-ink-nav hover:bg-cream"
          >
            {showTimes ? "Ẩn giờ" : "Hiện giờ"}
          </Button>
          <Button
            variant="outline"
            onClick={() => copyWeek()}
            disabled={isPending}
            title="Thêm ca + on-call của tuần trước vào tuần này (không ghi đè ca hay on-call đã có)"
            className="h-auto rounded-[11px] border-line-soft bg-cream-2 px-[15px] py-[9px] text-[14px] font-semibold text-ink-nav hover:bg-cream"
          >
            Copy tuần trước
          </Button>
          <Button
            variant="outline"
            onClick={() => setFullscreen((v) => !v)}
            aria-pressed={fullscreen}
            title={
              fullscreen
                ? "Thoát toàn màn hình (Esc)"
                : "Phủ toàn cửa sổ — ẩn sidebar và thanh trên để xem được nhiều dòng hơn"
            }
            className="h-auto rounded-[11px] border-line-soft bg-cream-2 px-[15px] py-[9px] text-[14px] font-semibold text-ink-nav hover:bg-cream"
          >
            {fullscreen ? "Thoát toàn màn hình" : "Toàn màn hình"}
          </Button>
          <Button
            variant="outline"
            onClick={() => setImportOpen(true)}
            title="Tải ảnh bảng roster in ra — Claude đọc ảnh, bạn duyệt lại rồi mới ghi vào tuần này"
            className="h-auto rounded-[11px] border-line-soft bg-cream-2 px-[15px] py-[9px] text-[14px] font-semibold text-ink-nav hover:bg-cream"
          >
            Nhập từ ảnh
          </Button>
          <Button
            variant="outline"
            onClick={() => setDutyOpen(true)}
            className="h-auto rounded-[11px] border-line-soft bg-cream-2 px-[15px] py-[9px] text-[14px] font-semibold text-ink-nav hover:bg-cream"
          >
            Export duty roster
          </Button>
          <Button
            onClick={() => setPublished(true)}
            className="h-auto rounded-[11px] bg-navy px-4 py-[9px] text-[14px] font-semibold text-cream hover:bg-navy/90"
          >
            {published ? "Published ✓" : "Publish roster"}
          </Button>
        </div>
      </div>

      {staff.length === 0 ? (
        <div className="mt-4 rounded-[16px] border border-dashed border-line-strong bg-cream-2 px-6 py-[40px] text-center text-[14px] text-ink-muted">
          No staff yet - add team members in Staff to roster them here.
        </div>
      ) : (
        <RosterGrid
          bands={bands}
          days={days}
          grid={grid}
          defs={defs}
          pickers={pickers}
          totals={totals}
          onCallByDay={onCallByDay}
          onCallOptions={onCallOptions}
          onOnCall={setOnCall}
          openCell={openCell}
          onOpen={openRosterCell}
          onClose={() => setOpenCell(null)}
          onToggle={toggleShift}
          onClear={clearCell}
          shiftUsage={shiftUsage}
          leaveByDay={leaveByDay}
          bandRequired={bandRequired}
          showTimes={showTimes}
          onOpenStaff={(s) => {
            // Dismiss any open cell picker first, so it isn't left hanging
            // behind the modal.
            setOpenCell(null);
            setEditStaff(s);
          }}
          notes={notes}
          onNote={setNote}
          // In the overlay the grid is the flex column's only growing child, so
          // it fills whatever the header leaves instead of guessing at the
          // portal chrome's height.
          scrollClass={fullscreen ? "min-h-0 flex-1" : undefined}
          onCopyStaffWeek={(staffId) => copyWeek(staffId)}
          copyPending={isPending}
          onAddShift={(role) => {
            // Same as opening the staff form: dismiss the picker so it isn't
            // left hanging behind the modal.
            setOpenCell(null);
            setAddShiftRole(role);
          }}
        />
      )}

      {/* Fill the whole week off a photo of the printed sheet. It writes through
          the server action and then refreshes, rather than merging into `grid`
          like the per-cell edits do: an import touches most of the week at
          once, and re-reading the week is cheaper to trust than replaying a
          hundred rows into seeded client state. */}
      <RosterImportModal
        open={importOpen}
        weekStartISO={weekStartISO}
        weekTitle={weekTitle}
        onClose={() => setImportOpen(false)}
        onApplied={(message, applied) => {
          setImportOpen(false);
          applyImportLocally(applied);
          setCopyNote(message);
        }}
      />
      <DutyRosterModal
        open={dutyOpen}
        form={dutyForm}
        dayOptions={dayOptions}
        onScope={(scope) => patchDuty({ scope })}
        onDay={(day) => patchDuty({ day })}
        onCancel={() => setDutyOpen(false)}
        onGenerate={() => {
          setDutyOpen(false);
          setDutyPreview(true);
        }}
      />
      <DutyRosterPreview
        open={dutyPreview}
        sheets={dutySheets}
        title={dutyTitle}
        onPrint={() => window.print()}
        onClose={() => setDutyPreview(false)}
      />
      {/* Staff detail, opened from a roster row. Same modal the Staff screen
          uses, so there is one place editing a staffer is defined. It closes
          itself on a successful save; saveStaff revalidates /portal/roster, so
          a changed name, colour or role band lands back on the grid. */}
      {/* Add a shift template without leaving the roster. Same modal the Staff
          screen's Shift-templates tab uses, so a template is defined in one
          place; saveShiftTemplate revalidates /portal/roster, so the new shift
          lands in the pickers (shiftTypes is a prop, not seeded state) without
          losing the grid edits held in local state. */}
      {addShiftRole !== null && (
        <ShiftTemplateForm
          shift={null}
          roles={roles}
          defaultRole={addShiftRole}
          onClose={() => setAddShiftRole(null)}
        />
      )}
      {editStaff && (
        <StaffForm
          staff={editStaff}
          roleOptions={roles.map((r) => r.name)}
          roleDefs={roles}
          groups={groups}
          onClose={() => setEditStaff(null)}
        />
      )}
    </div>
  );
}
