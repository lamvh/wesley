/**
 * Proves the per-assignment shift note (migration 0030_roster_shift_note.sql,
 * lib/actions/roster.ts::setRosterShiftNote) behaves the way the roster grid
 * assumes:
 *
 *   1. `roster_shifts.note` exists and is writable.
 *   2. A note is scoped to ONE (staff, date, shift) row - the same shift on
 *      another day, and the same shift for another staffer, stay empty. This is
 *      the whole point of putting it here instead of on shift_templates, where
 *      one note would show on every cell using that shift.
 *   3. Two shifts on the same staffer/day carry independent notes.
 *   4. Removing the assignment removes its note; re-adding starts blank rather
 *      than resurrecting the old one.
 *
 * Works on throwaway dates far in the future so it never disturbs real roster
 * data, and cleans up after itself.
 *
 * Run: npx tsx scripts/db/verify-roster-shift-note.mts
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createClient } from "@supabase/supabase-js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const env = (k: string) => {
  const line = readFileSync(join(root, ".env.local"), "utf8")
    .split("\n").find((l) => l.trim().startsWith(`${k}=`));
  return line?.slice(line.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "");
};
const db = createClient(env("NEXT_PUBLIC_SUPABASE_URL")!, env("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

const BUILDING = "wesley";
const DAY_A = "2099-02-02";
const DAY_B = "2099-02-03";
const DATES = [DAY_A, DAY_B];

let failed = false;
const check = (ok: boolean, msg: string) => {
  console.log(`${ok ? "✓" : "✗"} ${msg}`);
  if (!ok) failed = true;
};

const cleanup = () => db.from("roster_shifts").delete().in("shift_date", DATES);

const assign = (staffId: string, dateISO: string, shiftId: string) =>
  db.from("roster_shifts").insert({
    building_id: BUILDING, staff_id: staffId, shift_date: dateISO, shift_id: shiftId,
  });

// The exact write setRosterShiftNote runs, minus the Next.js plumbing.
const setNote = (staffId: string, dateISO: string, shiftId: string, note: string) =>
  db
    .from("roster_shifts")
    .update({ note: note.trim() || null })
    .eq("building_id", BUILDING)
    .eq("staff_id", staffId)
    .eq("shift_date", dateISO)
    .eq("shift_id", shiftId);

const noteOf = async (staffId: string, dateISO: string, shiftId: string) => {
  const { data } = await db
    .from("roster_shifts")
    .select("note")
    .eq("building_id", BUILDING)
    .eq("staff_id", staffId)
    .eq("shift_date", dateISO)
    .eq("shift_id", shiftId)
    .maybeSingle();
  return data?.note ?? null;
};

// ── 0. the column has to exist at all - everything below reads it ──
const { error: colErr } = await db.from("roster_shifts").select("note").limit(1);
if (colErr) {
  console.error(`✗ roster_shifts.note is missing: ${colErr.message}`);
  console.error("  → apply supabase/migrations/0030_roster_shift_note.sql first");
  process.exit(1);
}
check(true, "roster_shifts.note exists");

await cleanup();

const { data: staff } = await db.from("staff").select("id,name").limit(2);
const { data: shifts } = await db.from("shift_templates").select("id,name").limit(2);
if (!staff || staff.length < 2 || !shifts || shifts.length < 2) {
  console.error("✗ need at least 2 staff and 2 shift templates seeded");
  process.exit(1);
}
const [alice, bob] = staff;
const [shiftA, shiftB] = shifts;

// Alice works shiftA + shiftB on day A and shiftA again on day B; Bob works
// shiftA on day A. Only ONE of those four gets a note.
await assign(alice.id, DAY_A, shiftA.id);
await assign(alice.id, DAY_A, shiftB.id);
await assign(alice.id, DAY_B, shiftA.id);
await assign(bob.id, DAY_A, shiftA.id);

const NOTE = "đổi ca với Mai";
const { error: wErr } = await setNote(alice.id, DAY_A, shiftA.id, NOTE);
check(!wErr, `note saved${wErr ? `: ${wErr.message}` : ""}`);

check((await noteOf(alice.id, DAY_A, shiftA.id)) === NOTE, "the annotated assignment holds the note");
check(
  (await noteOf(alice.id, DAY_A, shiftB.id)) === null,
  "the OTHER shift on the same day stayed empty",
);
check(
  (await noteOf(alice.id, DAY_B, shiftA.id)) === null,
  "the SAME shift on another day stayed empty",
);
check(
  (await noteOf(bob.id, DAY_A, shiftA.id)) === null,
  "the SAME shift for another staffer stayed empty",
);

// ── 3. the second shift on that day carries its own, independent note ──
await setNote(alice.id, DAY_A, shiftB.id, "vào muộn 30'");
check(
  (await noteOf(alice.id, DAY_A, shiftA.id)) === NOTE &&
    (await noteOf(alice.id, DAY_A, shiftB.id)) === "vào muộn 30'",
  "two shifts on one day keep separate notes",
);

// ── 4. empty text clears back to null, not "" ──
await setNote(alice.id, DAY_A, shiftB.id, "   ");
check((await noteOf(alice.id, DAY_A, shiftB.id)) === null, "blank text clears the note to null");

// ── 5. removing the assignment removes the note; re-adding starts blank ──
await db
  .from("roster_shifts")
  .delete()
  .eq("staff_id", alice.id)
  .eq("shift_date", DAY_A)
  .eq("shift_id", shiftA.id);
await assign(alice.id, DAY_A, shiftA.id);
check(
  (await noteOf(alice.id, DAY_A, shiftA.id)) === null,
  "re-adding a removed shift starts with a blank note",
);

await cleanup();
console.log(failed ? "\n✗ FAIL" : "\n✓ PASS - notes are per-assignment");
process.exit(failed ? 1 : 0);
