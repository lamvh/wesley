// Shared resolution step for filling a whole week of the roster from an
// external source - a photo of the printed sheet (portal → "Nhập từ ảnh") or a
// hand-written week file (`scripts/db/import-roster-week.mts`). Pure: no DB, no
// AI, no server-only imports, so both callers share one implementation.
//
// Each entry names its staff member and shift by **id or by the text on the
// sheet**. The image path gets ids (Claude picks them from the catalog it is
// given), the CLI path writes template names by hand; resolving both here keeps
// one matcher instead of one per caller.

/** Weekday column order on the printed sheet, Monday first. */
export const ROSTER_IMPORT_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
export type RosterImportDay = (typeof ROSTER_IMPORT_DAYS)[number];

export function isRosterImportDay(v: string): v is RosterImportDay {
  return (ROSTER_IMPORT_DAYS as readonly string[]).includes(v);
}

/** One filled cell: this person works this shift on this weekday. */
export interface RosterImportEntry {
  day: RosterImportDay;
  /** staff id, or the name as printed in the sheet's Name column. */
  staff: string;
  /** shift-template id, or the shift text as printed in the cell. */
  shift: string;
  /** per-assignment note (e.g. "Orientation" written above the shift). */
  note?: string;
}

/** One day of the sheet's `On call` header row. */
export interface RosterImportOnCall {
  day: RosterImportDay;
  /** staff id, or the name as printed. */
  staff: string;
}

export interface RosterImportInput {
  /** ISO Monday the week is written to. */
  weekStart: string;
  entries: RosterImportEntry[];
  onCall: RosterImportOnCall[];
}

/** Staff/shift facts the matcher needs - a subset of the domain records so
 *  callers can pass either DB rows or view models. */
export interface RosterImportStaff {
  id: string;
  name: string;
  preferredName?: string;
}
export interface RosterImportShift {
  id: string;
  name: string;
}

/** A resolved assignment, ready to write. */
export interface RosterImportRow {
  day: RosterImportDay;
  dateISO: string;
  staffId: string;
  staffLabel: string;
  shiftId: string;
  shiftLabel: string;
  note: string;
}

/** A resolved on-call day, ready to write. */
export interface RosterImportOnCallRow {
  day: RosterImportDay;
  dateISO: string;
  staffId: string;
  staffLabel: string;
}

/** Something the matcher could not place. Never silently dropped: the preview
 *  lists these so the reader knows what the import will be missing. */
export interface RosterImportIssue {
  day: RosterImportDay;
  kind: "staff" | "shift";
  /** the id or text that failed to resolve. */
  text: string;
  reason: "unknown" | "ambiguous";
  /** the other half of the cell, for context in the preview ("Mon · Lusi"). */
  context: string;
}

export interface RosterImportPlan {
  weekStart: string;
  rows: RosterImportRow[];
  onCall: RosterImportOnCallRow[];
  issues: RosterImportIssue[];
}

/** Match key for a printed name. Lowercase, and everything that is not a letter
 *  or digit is dropped, so the sheet's punctuation (`N= 22:45 - 7:15`,
 *  `M: 6:45- 15:15`) and the en/em dashes in `time_label` stop mattering. */
export function rosterMatchKey(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function buildIndex<T extends { id: string }>(
  rows: T[],
  names: (r: T) => (string | undefined)[],
): { byId: Map<string, T>; byName: Map<string, T[]> } {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const byName = new Map<string, T[]>();
  for (const r of rows) {
    for (const n of names(r)) {
      if (!n) continue;
      const k = rosterMatchKey(n);
      if (!k) continue;
      byName.set(k, [...(byName.get(k) ?? []), r]);
    }
  }
  return { byId, byName };
}

/** Resolve one id-or-name against an index. `null` = not found, `"many"` =
 *  ambiguous, so the caller can report the two cases differently. */
function lookup<T extends { id: string }>(
  idx: { byId: Map<string, T>; byName: Map<string, T[]> },
  text: string,
): T | null | "many" {
  const direct = idx.byId.get(text.trim());
  if (direct) return direct;
  const hits = idx.byName.get(rosterMatchKey(text)) ?? [];
  if (hits.length === 1) return hits[0];
  return hits.length > 1 ? "many" : null;
}

/** The ISO date of one weekday column, counted off the week's Monday. */
export function rosterImportDate(weekStart: string, day: RosterImportDay): string {
  const d = new Date(`${weekStart}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + ROSTER_IMPORT_DAYS.indexOf(day));
  return d.toISOString().slice(0, 10);
}

/** True when `weekStart` is a Monday - every caller writes Mon–Sun weeks, and a
 *  week starting mid-week would silently shift every column by a day. */
export function isMondayISO(weekStart: string): boolean {
  const d = new Date(`${weekStart}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.getUTCDay() === 1;
}

const staffLabel = (s: RosterImportStaff) => s.preferredName?.trim() || s.name;

// Resolve every entry + on-call day against the live staff and shift-template
// lists. Duplicate assignments (the same staff/date/shift twice, e.g. from two
// overlapping photos of one sheet) collapse to one row, with the first note
// that carried text winning - the DB's unique constraint would reject the
// second row anyway, and a preview counting it twice would overstate the week.
export function resolveRosterImport(
  input: RosterImportInput,
  staff: RosterImportStaff[],
  shifts: RosterImportShift[],
): RosterImportPlan {
  const staffIdx = buildIndex(staff, (s) => [s.name, s.preferredName]);
  const shiftIdx = buildIndex(shifts, (t) => [t.name]);

  const rows = new Map<string, RosterImportRow>();
  const issues: RosterImportIssue[] = [];

  const fail = (
    day: RosterImportDay,
    kind: RosterImportIssue["kind"],
    text: string,
    hit: null | "many",
    context: string,
  ) => {
    const reason = hit === "many" ? "ambiguous" : "unknown";
    // One line per distinct problem - a name misread on five days is one thing
    // to fix, not five.
    if (!issues.some((i) => i.kind === kind && i.text === text && i.reason === reason)) {
      issues.push({ day, kind, text, reason, context });
    }
  };

  for (const e of input.entries) {
    const st = lookup(staffIdx, e.staff);
    if (st === null || st === "many") {
      fail(e.day, "staff", e.staff, st, e.shift);
      continue;
    }
    const sh = lookup(shiftIdx, e.shift);
    if (sh === null || sh === "many") {
      fail(e.day, "shift", e.shift, sh, staffLabel(st));
      continue;
    }
    const dateISO = rosterImportDate(input.weekStart, e.day);
    const key = `${st.id}::${dateISO}::${sh.id}`;
    const existing = rows.get(key);
    const note = (e.note ?? "").trim();
    if (existing) {
      if (!existing.note && note) existing.note = note;
      continue;
    }
    rows.set(key, {
      day: e.day,
      dateISO,
      staffId: st.id,
      staffLabel: staffLabel(st),
      shiftId: sh.id,
      shiftLabel: sh.name,
      note,
    });
  }

  // One on-call name per day (the table's unique key), last read wins.
  const onCall = new Map<string, RosterImportOnCallRow>();
  for (const o of input.onCall) {
    const st = lookup(staffIdx, o.staff);
    if (st === null || st === "many") {
      fail(o.day, "staff", o.staff, st, "On call");
      continue;
    }
    onCall.set(o.day, {
      day: o.day,
      dateISO: rosterImportDate(input.weekStart, o.day),
      staffId: st.id,
      staffLabel: staffLabel(st),
    });
  }

  return {
    weekStart: input.weekStart,
    rows: [...rows.values()],
    onCall: [...onCall.values()],
    issues,
  };
}
