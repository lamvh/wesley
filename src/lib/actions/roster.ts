"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getRosterDays, parseISODate, shiftWeek } from "@/lib/mock-data/roster-schedule";
import type { RosterCopiedOnCall, RosterCopyResult } from "@/types/domain";

const BUILDING = "wesley";

// Auto-save one shift toggle for a staffer on a date: delete the row if it
// already exists, otherwise insert it. Called on every picker click.
export async function toggleRosterShift(
  staffId: string,
  dateISO: string,
  shiftId: string,
): Promise<void> {
  if (!staffId || !dateISO || !shiftId) return;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("roster_shifts")
    .select("id")
    .eq("building_id", BUILDING)
    .eq("staff_id", staffId)
    .eq("shift_date", dateISO)
    .eq("shift_id", shiftId)
    .maybeSingle();
  if (error) throw new Error(`Failed to read roster cell: ${error.message}`);

  if (data) {
    const { error: delErr } = await supabase.from("roster_shifts").delete().eq("id", data.id);
    if (delErr) throw new Error(`Failed to remove shift: ${delErr.message}`);
  } else {
    const { error: insErr } = await supabase.from("roster_shifts").insert({
      building_id: BUILDING,
      staff_id: staffId,
      shift_date: dateISO,
      shift_id: shiftId,
    });
    if (insErr) throw new Error(`Failed to add shift: ${insErr.message}`);
  }
  revalidatePath("/portal/roster");
}

/** What the on-call half of a copy did: the days it filled in, how many days the
 *  source week had at all (so "nothing to copy" reads differently from "already
 *  up to date"), and whether it failed outright. */
interface OnCallCopy {
  added: RosterCopiedOnCall[];
  sourceCount: number;
  failed: boolean;
}

// Copy the previous week's on-call days one week on. Same merge-never-overwrite
// contract as the shifts above: `unique (building_id, on_call_date)` plus
// `ignoreDuplicates` means a day that already names someone keeps that person,
// so re-running adds nothing. Scoped to one staffer when `staffId` is given, so
// a per-row copy carries that person's own on-call days and nobody else's.
//
// Returns only the days actually filled in; a read/write failure returns [] and
// is reported as its own line rather than failing the shift copy that ran first
// — the shifts are already written by then, and rolling them back would cost the
// user the part that did work.
async function copyPreviousWeekOnCall(
  supabase: Awaited<ReturnType<typeof createClient>>,
  prevStartISO: string,
  prevEndISO: string,
  staffId?: string,
): Promise<OnCallCopy> {
  let query = supabase
    .from("roster_on_call")
    .select("on_call_date, staff_id")
    .eq("building_id", BUILDING)
    .gte("on_call_date", prevStartISO)
    .lte("on_call_date", prevEndISO);
  if (staffId) query = query.eq("staff_id", staffId);

  const { data: source, error: readErr } = await query;
  if (readErr) return { added: [], sourceCount: 0, failed: true };
  if (!source?.length) return { added: [], sourceCount: 0, failed: false };

  const rows = source.map((r) => ({
    building_id: BUILDING,
    // Same weekday, one week on.
    on_call_date: shiftWeek(r.on_call_date, 1),
    staff_id: r.staff_id,
  }));

  const { data: inserted, error: writeErr } = await supabase
    .from("roster_on_call")
    .upsert(rows, { onConflict: "building_id,on_call_date", ignoreDuplicates: true })
    .select("on_call_date, staff_id");
  if (writeErr) return { added: [], sourceCount: source.length, failed: true };

  return {
    added: (inserted ?? []).map((r) => ({ dateISO: r.on_call_date, staffId: r.staff_id })),
    sourceCount: source.length,
    failed: false,
  };
}

// Copy the previous week's assignments onto the week starting `weekStartISO`,
// for every staffer or just one when `staffId` is given. Covers both what the
// grid holds: the shift cells and the On call row.
//
// Merge, never overwrite: shifts the target week already has are left exactly as
// they are, and only the ones it is missing get added. That falls out of the
// `unique (staff_id, shift_date, shift_id)` constraint plus `ignoreDuplicates`,
// which makes the whole thing idempotent - pressing the button twice adds
// nothing the second time. `.select()` under DO NOTHING returns only the rows
// actually inserted, which is what the caller merges into its grid.
export async function copyPreviousWeek(
  weekStartISO: string,
  staffId?: string,
): Promise<RosterCopyResult> {
  if (!weekStartISO) return { added: [], onCallAdded: [], message: "Thiếu tuần đích." };

  const prevStartISO = shiftWeek(weekStartISO, -1);
  const prevEndISO = getRosterDays(parseISODate(prevStartISO))[6].iso;

  const supabase = await createClient();
  let query = supabase
    .from("roster_shifts")
    .select("staff_id, shift_date, shift_id")
    .eq("building_id", BUILDING)
    .gte("shift_date", prevStartISO)
    .lte("shift_date", prevEndISO);
  if (staffId) query = query.eq("staff_id", staffId);

  const { data: source, error: readErr } = await query;
  if (readErr) return { added: [], onCallAdded: [], message: "Không đọc được lịch tuần trước." };

  let added: RosterCopyResult["added"] = [];
  let shiftsFailed = false;

  if (source?.length) {
    const rows = source.map((r) => ({
      building_id: BUILDING,
      staff_id: r.staff_id,
      // Same weekday, one week on.
      shift_date: shiftWeek(r.shift_date, 1),
      shift_id: r.shift_id,
    }));

    const { data: inserted, error: writeErr } = await supabase
      .from("roster_shifts")
      .upsert(rows, { onConflict: "staff_id,shift_date,shift_id", ignoreDuplicates: true })
      .select("staff_id, shift_date, shift_id");
    if (writeErr) shiftsFailed = true;
    else
      added = (inserted ?? []).map((r) => ({
        staffId: r.staff_id,
        dateISO: r.shift_date,
        shiftId: r.shift_id,
      }));
  }

  // On-call is copied even when the source week has no shifts at all: the two
  // live in separate tables and a week can legitimately have one without the
  // other, so an empty shift source must not short-circuit it.
  const onCall = await copyPreviousWeekOnCall(supabase, prevStartISO, prevEndISO, staffId);

  if (added.length || onCall.added.length) revalidatePath("/portal/roster");

  return {
    added,
    onCallAdded: onCall.added,
    message: copyMessage(added.length, onCall, shiftsFailed, source?.length ?? 0),
  };
}

// One status line for the two halves of the copy, so a partial result (shifts
// copied, on-call failed) is never reported as a clean success. `undefined`
// means "it worked" — the view writes its own count line in that case.
function copyMessage(
  addedCount: number,
  onCall: OnCallCopy,
  shiftsFailed: boolean,
  sourceShiftCount: number,
): string | undefined {
  if (shiftsFailed && onCall.failed) return "Không chép được lịch, thử lại.";
  if (shiftsFailed)
    return onCall.added.length
      ? `Đã chép ${onCall.added.length} ngày on-call, nhưng không chép được ca — thử lại.`
      : "Không chép được ca, thử lại.";
  if (onCall.failed)
    return addedCount
      ? `Đã chép ${addedCount} ca, nhưng không chép được on-call — thử lại.`
      : "Không chép được on-call, thử lại.";
  if (addedCount || onCall.added.length) return undefined;
  if (!sourceShiftCount && !onCall.sourceCount)
    return "Tuần trước chưa có ca hay on-call nào để chép.";
  return "Tuần này đã có đủ ca và on-call của tuần trước.";
}

/** Longest note kept. Long enough for a handover line ("đổi ca với Mai, vào
 *  muộn 30'"), short enough that a cell chip stays a chip. */
const NOTE_MAX = 200;

// Save the note on ONE assignment (staff × date × shift). Empty text clears it
// back to null rather than storing "", so `note` is either absent or meaningful.
//
// Targets the row by its natural key instead of an id: the client works in
// (staffId, dateISO, shiftId) terms and never sees the row id. A note for an
// assignment that no longer exists updates nothing - the shift was removed
// while the picker was open, and the note has nothing left to annotate.
export async function setRosterShiftNote(
  staffId: string,
  dateISO: string,
  shiftId: string,
  note: string,
): Promise<void> {
  if (!staffId || !dateISO || !shiftId) return;
  const trimmed = note.trim().slice(0, NOTE_MAX);
  const supabase = await createClient();
  const { error } = await supabase
    .from("roster_shifts")
    .update({ note: trimmed || null })
    .eq("building_id", BUILDING)
    .eq("staff_id", staffId)
    .eq("shift_date", dateISO)
    .eq("shift_id", shiftId);
  if (error) throw new Error(`Failed to save shift note: ${error.message}`);
  revalidatePath("/portal/roster");
}

// Clear every shift for a staffer on a date ("Day off").
export async function clearRosterCell(staffId: string, dateISO: string): Promise<void> {
  if (!staffId || !dateISO) return;
  const supabase = await createClient();
  const { error } = await supabase
    .from("roster_shifts")
    .delete()
    .eq("building_id", BUILDING)
    .eq("staff_id", staffId)
    .eq("shift_date", dateISO);
  if (error) throw new Error(`Failed to clear roster cell: ${error.message}`);
  revalidatePath("/portal/roster");
}

// Auto-save the on-call picker for one date: upsert the covering staffer.
export async function setOnCallDay(dateISO: string, staffId: string): Promise<void> {
  if (!dateISO || !staffId) return;
  const supabase = await createClient();
  const { error } = await supabase
    .from("roster_on_call")
    .upsert(
      { building_id: BUILDING, on_call_date: dateISO, staff_id: staffId },
      { onConflict: "building_id,on_call_date" },
    );
  if (error) throw new Error(`Failed to set on-call: ${error.message}`);
  revalidatePath("/portal/roster");
}

// Clear the on-call assignment for a date (picker set back to "—").
export async function clearOnCallDay(dateISO: string): Promise<void> {
  if (!dateISO) return;
  const supabase = await createClient();
  const { error } = await supabase
    .from("roster_on_call")
    .delete()
    .eq("building_id", BUILDING)
    .eq("on_call_date", dateISO);
  if (error) throw new Error(`Failed to clear on-call: ${error.message}`);
  revalidatePath("/portal/roster");
}
