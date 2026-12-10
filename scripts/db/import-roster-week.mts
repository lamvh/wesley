/**
 * Fills one week of the duty roster from a JSON week file.
 *
 * Run: npx tsx scripts/db/import-roster-week.mts scripts/db/roster-weeks/2026-09-07.json [--replace] [--dry]
 *
 * The JSON mirrors the printed STAFF ROSTER sheet: one entry per staff row, a
 * shift-template name (or {shift, note}) per weekday column. Names are resolved
 * against the live DB by `src/lib/roster-import.ts` - the same resolver the
 * portal's "Nhập từ ảnh" flow uses, so a name that matches in one path matches
 * in the other.
 *
 * --replace wipes the week's existing roster_shifts + roster_on_call rows for
 * the building first (re-import of a corrected sheet). Default is upsert: rows
 * already there survive, notes get refreshed.
 * --dry resolves + prints the plan without touching the DB.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, isAbsolute } from "node:path";
import pg from "pg";
import {
  ROSTER_IMPORT_DAYS,
  isMondayISO,
  resolveRosterImport,
  rosterImportDate,
  type RosterImportDay,
  type RosterImportEntry,
  type RosterImportOnCall,
} from "@/lib/roster-import";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

type ShiftEntry = string | { shift: string; note?: string };
interface WeekFile {
  weekStart: string;                       // ISO Monday
  buildingId: string;                      // roster owner building (rows may still use Lodge shifts)
  onCall?: Partial<Record<RosterImportDay, string>>;
  assignments: { staff: string; shifts: Partial<Record<RosterImportDay, ShiftEntry[]>> }[];
}

function readEnv(key: string): string | undefined {
  const raw = readFileSync(join(root, ".env.local"), "utf8");
  const line = raw.split("\n").find((l) => l.trim().startsWith(`${key}=`));
  return line?.slice(line.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "");
}

function pgConfig() {
  const url = readEnv("DIRECT_URL") ?? readEnv("DATABASE_URL");
  if (!url) throw new Error("DIRECT_URL / DATABASE_URL missing in .env.local");
  const m = url.match(/^postgres(?:ql)?:\/\/([^:]+):(.*)@([^:/?]+)(?::(\d+))?\/([^?]+)/);
  if (!m) throw new Error("Could not parse DIRECT_URL / DATABASE_URL");
  const [, user, urlPw, host, port, database] = m;
  return {
    user, password: readEnv("SUPABASE_DB_PASSWORD") ?? urlPw, host,
    port: port ? Number(port) : 5432, database, ssl: { rejectUnauthorized: false as const },
  };
}

/** Week file → the flat (day, staff, shift) entries the shared resolver takes. */
function flatten(week: WeekFile): { entries: RosterImportEntry[]; onCall: RosterImportOnCall[] } {
  const entries: RosterImportEntry[] = [];
  for (const row of week.assignments) {
    for (const day of ROSTER_IMPORT_DAYS) {
      for (const cell of row.shifts[day] ?? []) {
        entries.push({
          day,
          staff: row.staff,
          shift: typeof cell === "string" ? cell : cell.shift,
          note: typeof cell === "string" ? undefined : cell.note,
        });
      }
    }
  }
  const onCall = Object.entries(week.onCall ?? {}).map(([day, staff]) => ({
    day: day as RosterImportDay,
    staff: staff as string,
  }));
  return { entries, onCall };
}

async function main() {
  const rel = process.argv[2];
  if (!rel) throw new Error("Usage: import-roster-week.mts <week.json> [--replace] [--dry]");
  const replace = process.argv.includes("--replace");
  const dry = process.argv.includes("--dry");
  const week: WeekFile = JSON.parse(readFileSync(isAbsolute(rel) ? rel : join(root, rel), "utf8"));

  if (!isMondayISO(week.weekStart)) throw new Error(`weekStart ${week.weekStart} is not a Monday`);

  const client = new pg.Client(pgConfig());
  await client.connect();
  try {
    const staff = (await client.query(
      "select id, name, coalesce(preferred_name,'') as preferred_name, status from staff",
    )).rows as { id: string; name: string; preferred_name: string; status: string }[];
    const shifts = (await client.query("select id, name from shift_templates")).rows as
      { id: string; name: string }[];

    const { entries, onCall } = flatten(week);
    const plan = resolveRosterImport(
      { weekStart: week.weekStart, entries, onCall },
      staff.map((s) => ({ id: s.id, name: s.name, preferredName: s.preferred_name })),
      shifts,
    );

    // Every problem is listed before anything is written - a half-filled week
    // is worse than an empty one.
    if (plan.issues.length > 0) {
      console.error(`Unresolved (${plan.issues.length}) - nothing written:`);
      for (const i of plan.issues) {
        console.error(`  - ${i.kind} "${i.text}" (${i.day} · ${i.context}): ${i.reason}`);
      }
      process.exit(1);
    }
    const inactive = new Set(staff.filter((s) => s.status !== "Active").map((s) => s.id));
    for (const r of plan.rows) {
      if (inactive.has(r.staffId)) console.warn(`warn: ${r.staffLabel} is not Active (still imported)`);
    }

    console.log(
      `${plan.rows.length} shift assignments, ${plan.onCall.length} on-call days for week ${week.weekStart}`,
    );
    if (dry) {
      for (const r of plan.rows) {
        console.log(`  ${r.dateISO} ${r.staffLabel} ${r.day} ${r.shiftLabel}${r.note ? ` [${r.note}]` : ""}`);
      }
      return;
    }

    await client.query("begin");
    const end = rosterImportDate(week.weekStart, "Sun");
    if (replace) {
      await client.query("delete from roster_shifts where building_id = $1 and shift_date between $2 and $3", [week.buildingId, week.weekStart, end]);
      await client.query("delete from roster_on_call where building_id = $1 and on_call_date between $2 and $3", [week.buildingId, week.weekStart, end]);
    }
    for (const r of plan.rows) {
      await client.query(
        `insert into roster_shifts (building_id, staff_id, shift_date, shift_id, note)
         values ($1,$2,$3,$4,$5)
         on conflict (staff_id, shift_date, shift_id) do update set note = excluded.note`,
        [week.buildingId, r.staffId, r.dateISO, r.shiftId, r.note || null],
      );
    }
    for (const o of plan.onCall) {
      await client.query(
        `insert into roster_on_call (building_id, on_call_date, staff_id)
         values ($1,$2,$3)
         on conflict (building_id, on_call_date) do update set staff_id = excluded.staff_id`,
        [week.buildingId, o.dateISO, o.staffId],
      );
    }
    await client.query("commit");
    console.log(`Filled week ${week.weekStart} .. ${end} (${week.buildingId})`);
  } catch (e) {
    await client.query("rollback").catch(() => {});
    throw e;
  } finally {
    await client.end();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
