/**
 * Proves the DB behaviour the on-call half of "copy last week"
 * (lib/actions/roster.ts::copyPreviousWeekOnCall) is built on:
 *
 *   1. upsert(..., { onConflict: "building_id,on_call_date",
 *                    ignoreDuplicates: true }).select()
 *      returns ONLY the days actually inserted - that list is what the client
 *      merges into its On call row, so over-reporting would make the row claim
 *      days it never changed.
 *   2. Running it twice adds nothing the second time (idempotent).
 *   3. A day the target week already assigned keeps ITS OWN person - the copy
 *      must never reassign on-call out from under a hand edit. This is the one
 *      that matters: `unique (building_id, on_call_date)` means one person per
 *      day, so an overwriting upsert would silently replace whoever was there.
 *   4. Scoping to one staffer copies only that person's on-call days.
 *
 * Works on throwaway dates far in the future so it never disturbs real roster
 * data, and cleans up after itself.
 *
 * Run: npx tsx scripts/db/verify-roster-copy-week-on-call.mts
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
// Mondays well past any real roster.
const PREV_WEEK = "2099-01-05";
const PREV_TUE = "2099-01-06";
const PREV_END = "2099-01-11";
const THIS_WEEK = "2099-01-12";
const THIS_TUE = "2099-01-13";
const ALL_DATES = [PREV_WEEK, PREV_TUE, THIS_WEEK, THIS_TUE];

const plusWeek = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, m - 1, d + 7);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
};

let failed = false;
const check = (ok: boolean, msg: string) => {
  console.log(`${ok ? "✓" : "✗"} ${msg}`);
  if (!ok) failed = true;
};

const cleanup = () => db.from("roster_on_call").delete().in("on_call_date", ALL_DATES);

const setOnCall = (dateISO: string, staffId: string) =>
  db.from("roster_on_call").insert({
    building_id: BUILDING, on_call_date: dateISO, staff_id: staffId,
  });

const onCallOn = async (dateISO: string) => {
  const { data } = await db
    .from("roster_on_call")
    .select("staff_id")
    .eq("building_id", BUILDING)
    .eq("on_call_date", dateISO)
    .maybeSingle();
  return data?.staff_id ?? null;
};

// The exact query copyPreviousWeekOnCall runs, minus the Next.js plumbing.
async function copy(staffId?: string) {
  let q = db
    .from("roster_on_call")
    .select("on_call_date, staff_id")
    .eq("building_id", BUILDING)
    .gte("on_call_date", PREV_WEEK)
    .lte("on_call_date", PREV_END);
  if (staffId) q = q.eq("staff_id", staffId);

  const { data: source, error } = await q;
  if (error) throw new Error(`read failed: ${error.message}`);
  if (!source?.length) return [];

  const rows = source.map((r) => ({
    building_id: BUILDING,
    on_call_date: plusWeek(r.on_call_date),
    staff_id: r.staff_id,
  }));

  const { data: inserted, error: wErr } = await db
    .from("roster_on_call")
    .upsert(rows, { onConflict: "building_id,on_call_date", ignoreDuplicates: true })
    .select("on_call_date, staff_id");
  if (wErr) throw new Error(`write failed: ${wErr.message}`);
  return inserted ?? [];
}

await cleanup();

const { data: staff } = await db.from("staff").select("id,name").limit(2);
if (!staff || staff.length < 2) {
  console.error("✗ need at least 2 staff seeded");
  process.exit(1);
}
const [alice, bob] = staff;

// ── seed last week: Alice on call Monday, Bob on call Tuesday ──
await setOnCall(PREV_WEEK, alice.id);
await setOnCall(PREV_TUE, bob.id);

// ── 1. first copy moves both days to the same weekday, one week on ──
const first = await copy();
check(first.length === 2, `first copy reported ${first.length} day(s), expected 2`);
const firstByDate = Object.fromEntries(first.map((r) => [r.on_call_date, r.staff_id]));
check(
  firstByDate[THIS_WEEK] === alice.id && firstByDate[THIS_TUE] === bob.id,
  `landed as ${JSON.stringify(firstByDate)} (expected ${THIS_WEEK}→Alice, ${THIS_TUE}→Bob)`,
);

// ── 2. second copy is a no-op ──
const second = await copy();
check(second.length === 0, `second copy reported ${second.length} day(s), expected 0 (idempotent)`);

// ── 3. a day the target week already assigned keeps its own person ──
await db.from("roster_on_call").delete().eq("on_call_date", THIS_WEEK);
await setOnCall(THIS_WEEK, bob.id); // hand edit: Bob covers Monday this week
const third = await copy();
check(third.length === 0, `copy over a hand-edited week added ${third.length} day(s), expected 0`);
check(
  (await onCallOn(THIS_WEEK)) === bob.id,
  "hand-edited Monday still names its own person after the copy",
);

// ── 4. scoping to one staffer copies only that staffer's on-call days ──
await cleanup();
await setOnCall(PREV_WEEK, alice.id);
const bobOnly = await copy(bob.id);
check(bobOnly.length === 0, `copy scoped to Bob added ${bobOnly.length} day(s), expected 0`);
const aliceOnly = await copy(alice.id);
check(
  aliceOnly.length === 1 && aliceOnly[0]?.on_call_date === THIS_WEEK,
  `copy scoped to Alice added ${aliceOnly.length} day(s) (expected 1 on ${THIS_WEEK})`,
);

await cleanup();
console.log(failed ? "\n✗ FAIL" : "\n✓ PASS - on-call merge semantics hold");
process.exit(failed ? 1 : 0);
