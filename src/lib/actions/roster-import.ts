"use server";
// Portal → Roster → "Nhập từ ảnh": the two server steps behind the import
// modal. Reading the images and writing the week are deliberately separate
// actions so a human sees what was read before anything is written - vision on
// a dense hand-annotated sheet is good, not infallible, and a wrong shift sends
// someone to work at the wrong hour.
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { activeStaff, getShiftTemplates, getStaff } from "@/lib/data/staff";
import {
  extractRosterFromImages,
  isRosterImageMedia,
  ROSTER_IMAGE_LIMIT,
  ROSTER_IMAGE_MAX_BYTES,
  type RosterImage,
} from "@/lib/roster-image-extract";
import {
  isMondayISO,
  resolveRosterImport,
  rosterImportDate,
  type RosterImportPlan,
} from "@/lib/roster-import";

const BUILDING = "wesley";

/** Either the plan to preview, or a message to show in the modal. Errors come
 *  back as data rather than thrown: the caller is a form in a modal, and a
 *  thrown server-action error there surfaces as an opaque digest. */
export type RosterImportReadResult =
  | { ok: true; weekLabel: string; plan: RosterImportPlan }
  | { ok: false; message: string };

export type RosterImportApplyResult =
  | { ok: true; shifts: number; onCallDays: number; replaced: boolean }
  | { ok: false; message: string };

// Step 1: read the uploaded sheet photos into a resolved, previewable plan.
// Nothing is written here.
export async function readRosterImages(formData: FormData): Promise<RosterImportReadResult> {
  const weekStart = String(formData.get("weekStart") ?? "");
  if (!isMondayISO(weekStart)) return { ok: false, message: "Tuần đích không hợp lệ." };

  const files = formData.getAll("images").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length === 0) return { ok: false, message: "Chưa chọn ảnh nào." };
  if (files.length > ROSTER_IMAGE_LIMIT) {
    return { ok: false, message: `Tối đa ${ROSTER_IMAGE_LIMIT} ảnh mỗi lần.` };
  }

  const images: RosterImage[] = [];
  for (const f of files) {
    if (!isRosterImageMedia(f.type)) {
      return { ok: false, message: `"${f.name}" không phải PNG/JPEG/WebP/GIF.` };
    }
    if (f.size > ROSTER_IMAGE_MAX_BYTES) {
      return { ok: false, message: `"${f.name}" lớn hơn 5MB — chụp lại hoặc nén bớt.` };
    }
    images.push({
      mediaType: f.type,
      data: Buffer.from(await f.arrayBuffer()).toString("base64"),
    });
  }

  if (!process.env.ANTHROPIC_API_KEY) {
    return {
      ok: false,
      message: "Thiếu ANTHROPIC_API_KEY trong .env.local — chưa gọi được Claude để đọc ảnh.",
    };
  }

  const [staff, shifts] = await Promise.all([getStaff(), getShiftTemplates()]);
  // Only staff who still hold a roster row can be assigned; an inactive person
  // in the catalog invites the model to match a name the grid will not show.
  const roster = activeStaff(staff);

  try {
    const { weekLabel, input } = await extractRosterFromImages(
      images,
      weekStart,
      roster.map((s) => ({
        id: s.id,
        name: s.name,
        preferredName: s.preferredName,
        role: s.roles[0],
      })),
      shifts.map((t) => ({
        id: t.id,
        name: t.name,
        time: t.time,
        role: t.role,
        building: t.building,
      })),
    );
    const plan = resolveRosterImport(
      input,
      roster.map((s) => ({ id: s.id, name: s.name, preferredName: s.preferredName })),
      shifts.map((t) => ({ id: t.id, name: t.name })),
    );
    return { ok: true, weekLabel, plan };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Đọc ảnh thất bại." };
  }
}

/** What the modal sends back to be written - the rows it showed, nothing more. */
export interface RosterImportApplyInput {
  weekStart: string;
  rows: { staffId: string; dateISO: string; shiftId: string; note: string }[];
  onCall: { staffId: string; dateISO: string }[];
  /** wipe the week first (re-import of a corrected sheet) instead of merging. */
  replace: boolean;
}

// Step 2: write the previewed plan. Every id and date is re-checked against the
// DB here - the plan travelled through the client, so the action cannot treat
// it as trustworthy just because step 1 produced it.
export async function applyRosterImport(
  input: RosterImportApplyInput,
): Promise<RosterImportApplyResult> {
  const { weekStart, replace } = input;
  if (!isMondayISO(weekStart)) return { ok: false, message: "Tuần đích không hợp lệ." };
  const weekEnd = rosterImportDate(weekStart, "Sun");
  const inWeek = (d: string) => d >= weekStart && d <= weekEnd;

  const [staff, shifts] = await Promise.all([getStaff(), getShiftTemplates()]);
  const staffIds = new Set(activeStaff(staff).map((s) => s.id));
  const shiftIds = new Set(shifts.map((t) => t.id));

  const rows = input.rows.filter(
    (r) => staffIds.has(r.staffId) && shiftIds.has(r.shiftId) && inWeek(r.dateISO),
  );
  const onCall = input.onCall.filter((o) => staffIds.has(o.staffId) && inWeek(o.dateISO));
  if (rows.length === 0 && onCall.length === 0) {
    return { ok: false, message: "Không có dòng nào hợp lệ để ghi." };
  }

  const supabase = await createClient();

  if (replace) {
    const { error: delShifts } = await supabase
      .from("roster_shifts")
      .delete()
      .eq("building_id", BUILDING)
      .gte("shift_date", weekStart)
      .lte("shift_date", weekEnd);
    if (delShifts) return { ok: false, message: `Xoá ca cũ thất bại: ${delShifts.message}` };

    const { error: delOnCall } = await supabase
      .from("roster_on_call")
      .delete()
      .eq("building_id", BUILDING)
      .gte("on_call_date", weekStart)
      .lte("on_call_date", weekEnd);
    if (delOnCall) return { ok: false, message: `Xoá on-call cũ thất bại: ${delOnCall.message}` };
  }

  // Upsert, not insert: without --replace a shift the week already has must
  // survive (and re-running the same import must not fail on the unique key).
  // The note follows the assignment, so a re-read with a corrected note wins.
  const { error: shiftErr } = await supabase.from("roster_shifts").upsert(
    rows.map((r) => ({
      building_id: BUILDING,
      staff_id: r.staffId,
      shift_date: r.dateISO,
      shift_id: r.shiftId,
      note: r.note.trim() || null,
    })),
    { onConflict: "staff_id,shift_date,shift_id" },
  );
  if (shiftErr) return { ok: false, message: `Ghi ca thất bại: ${shiftErr.message}` };

  if (onCall.length > 0) {
    const { error: onCallErr } = await supabase.from("roster_on_call").upsert(
      onCall.map((o) => ({
        building_id: BUILDING,
        on_call_date: o.dateISO,
        staff_id: o.staffId,
      })),
      { onConflict: "building_id,on_call_date" },
    );
    if (onCallErr) return { ok: false, message: `Ghi on-call thất bại: ${onCallErr.message}` };
  }

  revalidatePath("/portal/roster");
  return { ok: true, shifts: rows.length, onCallDays: onCall.length, replaced: replace };
}
