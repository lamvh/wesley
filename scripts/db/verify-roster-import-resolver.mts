/**
 * Proves the shared roster-import resolver (src/lib/roster-import.ts) behaves
 * the way both callers depend on - the portal's "Nhập từ ảnh" flow, which feeds
 * it ids Claude picked off the sheet, and import-roster-week.mts, which feeds it
 * template names typed by hand:
 *
 *   1. Ids resolve, and so do names and preferred names, in one pass.
 *   2. The printed sheet's punctuation does not matter ("N= 22:45 - 7:15" finds
 *      the "N: 22:45 - 7:15" template) - the whole reason the key strips it.
 *   3. A name matching two staff rows is reported as ambiguous, not guessed at.
 *      Two such pairs exist in the live data (Tran Quynh Trang, Tien Nguyen).
 *   4. An unknown name is reported, never silently dropped.
 *   5. The same (staff, date, shift) read twice collapses to one row, with a
 *      note surviving from whichever copy carried one - two photos of one sheet
 *      must not double-count the week.
 *   6. Weekday columns map onto the right calendar dates, and a weekStart that
 *      is not a Monday is rejected before it can shift every column by a day.
 *
 * Read-only: resolves against the live staff/shift_templates and writes nothing.
 *
 * Run: npx tsx scripts/db/verify-roster-import-resolver.mts
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import pg from "pg";
import {
  isMondayISO,
  resolveRosterImport,
  rosterImportDate,
  type RosterImportEntry,
} from "@/lib/roster-import";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const env = (k: string) => {
  const line = readFileSync(join(root, ".env.local"), "utf8")
    .split("\n").find((l) => l.trim().startsWith(`${k}=`));
  return line?.slice(line.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "");
};

const url = env("DIRECT_URL") ?? env("DATABASE_URL");
if (!url) throw new Error("DIRECT_URL / DATABASE_URL missing in .env.local");
const m = url.match(/^postgres(?:ql)?:\/\/([^:]+):(.*)@([^:/?]+)(?::(\d+))?\/([^?]+)/);
if (!m) throw new Error("Could not parse DIRECT_URL / DATABASE_URL");
const client = new pg.Client({
  user: m[1], password: env("SUPABASE_DB_PASSWORD") ?? m[2], host: m[3],
  port: m[4] ? Number(m[4]) : 5432, database: m[5], ssl: { rejectUnauthorized: false as const },
});
await client.connect();

const staff = (await client.query(
  "select id, name, coalesce(preferred_name,'') as preferred_name from staff",
)).rows.map((r) => ({ id: r.id, name: r.name, preferredName: r.preferred_name }));
const shifts = (await client.query("select id, name from shift_templates")).rows as
  { id: string; name: string }[];
await client.end();

const WEEK = "2026-09-07"; // a Monday
let failed = false;
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? "✓" : "✗"} ${label}`);
  if (!ok) failed = true;
};

const resolve = (entries: RosterImportEntry[], onCall: { day: "Mon"; staff: string }[] = []) =>
  resolveRosterImport({ weekStart: WEEK, entries, onCall }, staff, shifts);

const nightShift = shifts.find((s) => s.name === "N: 22:45 - 7:15");
const senShift = shifts.find((s) => s.name === "Sen: 6:45 - 15:15");
const minn = staff.find((s) => s.preferredName === "Minn");
if (!nightShift || !senShift || !minn) throw new Error("Fixtures missing from the live DB");

// ── 1. ids and names resolve in one pass ──
{
  const plan = resolve([
    { day: "Mon", staff: minn.id, shift: nightShift.id },          // ids (image path)
    { day: "Tue", staff: minn.name, shift: senShift.name },        // full name + template name
    { day: "Wed", staff: "Minn", shift: senShift.name },           // preferred name (CLI path)
  ]);
  check(
    plan.issues.length === 0 && plan.rows.length === 3 &&
      plan.rows.every((r) => r.staffId === minn.id),
    "ids, full names and preferred names all resolve to the same staffer",
  );
}

// ── 2. the sheet's punctuation is irrelevant ──
{
  const plan = resolve([{ day: "Mon", staff: "Minn", shift: "N= 22:45 - 7:15" }]);
  check(
    plan.issues.length === 0 && plan.rows[0]?.shiftId === nightShift.id,
    'sheet spelling "N= 22:45 - 7:15" finds the "N: 22:45 - 7:15" template',
  );
}

// ── 3. an ambiguous name is reported, not guessed ──
{
  const dupe = staff.filter((s) => staff.filter((o) => o.name === s.name).length > 1)[0];
  const plan = resolve([{ day: "Mon", staff: dupe.name, shift: senShift.name }]);
  check(
    plan.rows.length === 0 && plan.issues[0]?.reason === "ambiguous",
    `a name held by two staff rows ("${dupe.name}") is reported as ambiguous`,
  );
}

// ── 4. an unknown name is reported ──
{
  const plan = resolve([
    { day: "Mon", staff: "Nobody Here", shift: senShift.name },
    { day: "Tue", staff: "Minn", shift: "Ca không tồn tại" },
  ]);
  check(
    plan.rows.length === 0 && plan.issues.length === 2 &&
      plan.issues.every((i) => i.reason === "unknown"),
    "an unknown staffer and an unknown shift are both reported",
  );
}

// ── 5. the same cell read twice collapses, keeping the note ──
{
  const plan = resolve([
    { day: "Mon", staff: "Minn", shift: senShift.name },
    { day: "Mon", staff: "Minn", shift: senShift.name, note: "Orientation" },
  ]);
  check(
    plan.rows.length === 1 && plan.rows[0].note === "Orientation",
    "a duplicate read collapses to one row and keeps the note",
  );
}

// ── 6. weekday → date, and the Monday guard ──
{
  check(
    rosterImportDate(WEEK, "Mon") === "2026-09-07" &&
      rosterImportDate(WEEK, "Sun") === "2026-09-13",
    "Mon–Sun columns map onto 2026-09-07 .. 2026-09-13",
  );
  check(
    isMondayISO(WEEK) && !isMondayISO("2026-09-08"),
    "a weekStart that is not a Monday is rejected",
  );
}

console.log(failed ? "\n✗ FAIL" : "\n✓ PASS - roster import resolver");
process.exit(failed ? 1 : 0);
