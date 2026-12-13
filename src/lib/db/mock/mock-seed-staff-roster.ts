// Demo seed for the staff / roster screens: role bands + role registry, 10
// Wesley staff, 8 shift templates (6 Wesley, 2 Lodge) and ONE week of roster
// (the current Auckland week, Mon-Sun) with on-call. Shapes mirror the old
// the old Supabase staff seed + role-group setup so the grid looks
// like production. Everything else in the demo DB stays empty.
import type { Row } from "./mock-store";

const B = "wesley";

const ROLE_GROUPS: Row[] = [
  { id: "nurses", building_id: B, label: "Nurse", color: "#2C3563", tint: "#E4E6F2", sort_order: 0 },
  { id: "hcas", building_id: B, label: "HCA", color: "#2C5A6E", tint: "#D8EAF0", sort_order: 1 },
  { id: "care_takers", building_id: B, label: "Care Takers", color: "#3F5137", tint: "#E5EBDD", sort_order: 2 },
  { id: "kitchen", building_id: B, label: "Kitchen", color: "#8A6516", tint: "#F3E8CE", sort_order: 3 },
];

// [name, group, color, tint, hourly rate]
const ROLES: [string, string | null, string, string, number][] = [
  ["Registered Nurse", "nurses", "#2C3563", "#E4E6F2", 42],
  ["Carer", "hcas", "#2C5A6E", "#D8EAF0", 28],
  ["Care Taker", "care_takers", "#3F5137", "#E5EBDD", 26],
  ["Kitchen", "kitchen", "#8A6516", "#F3E8CE", 25],
  ["Team Leader", null, "#7a7163", "#EFE7D7", 34],
  ["Activities", null, "#9A4A70", "#F7DFEA", 27],
];

// [id, name, role, initials, color, contract, hours, phone, start, annual, taken]
const STAFF: [string, string, string, string, string, string, number, string, string, number, number][] = [
  ["st-aroha", "Aroha Ngata", "Registered Nurse", "AN", "#6E875E", "Full-time", 40, "021 555 012", "Mar 2021", 20, 6],
  ["st-david", "David Cho", "Registered Nurse", "DC", "#8a6ba3", "Full-time", 40, "021 555 034", "Aug 2020", 20, 4],
  ["st-priya", "Priya Nair", "Registered Nurse", "PN", "#a3586b", "Part-time", 24, "021 555 101", "Apr 2023", 16, 2],
  ["st-mere", "Mere Solomon", "Team Leader", "MS", "#b06a5a", "Full-time", 38, "021 555 056", "Jan 2019", 20, 12],
  ["st-tomasi", "Tomasi Fifita", "Carer", "TF", "#5b8f9a", "Full-time", 40, "021 555 078", "Feb 2022", 20, 8],
  ["st-hong", "Hong Le", "Carer", "HL", "#BE7350", "Part-time", 24, "021 555 090", "Jun 2022", 16, 5],
  ["st-candy", "Candy Tian", "Carer", "CT", "#7d8f4e", "Full-time", 40, "021 555 123", "Sep 2023", 20, 3],
  ["st-lam", "Vo Hoang Lam", "Carer", "VL", "#4f6fa8", "Casual", 16, "021 555 167", "Nov 2023", 8, 0],
  ["st-grace", "Grace Lin", "Carer", "GL", "#3F5137", "Part-time", 20, "021 555 145", "May 2022", 16, 4],
  ["st-thang", "LE Anh Thang", "Carer", "AT", "#3d6b74", "Casual", 10, "021 555 180", "Feb 2024", 8, 1],
];

// [id, building, name, time label, required headcount, role, paid hours, color, tint, border]
const SHIFTS: [string, string, string, string, number, string, number, string, string, string][] = [
  ["sh1", "wesley", "Morning", "6:45 – 15:15", 2, "Carer", 8, "#87651A", "#FCF4DC", "#EAD9A4"],
  ["sh2", "wesley", "RN Day", "7:00 – 15:30", 1, "Registered Nurse", 8, "#8A6516", "#FBEFC8", "#E7CE8A"],
  ["sh3", "wesley", "Afternoon", "14:45 – 22:15", 1, "Carer", 7, "#9A4A70", "#F7DFEA", "#E5B2CB"],
  ["sh4", "wesley", "RN Late", "14:30 – 23:00", 1, "Registered Nurse", 8, "#A24E2A", "#F7DDCC", "#E8AE88"],
  ["sh5", "wesley", "Night", "23:45 – 8:15", 1, "Carer", 8, "#3B4E74", "#E3E8F5", "#B4C1DF"],
  ["sh6", "wesley", "Team Leader", "8:00 – 16:30", 1, "Team Leader", 8, "#2C5A6E", "#D8EAF0", "#9FC5D4"],
  ["lo1", "lodge", "Lodge Day", "7:00 – 15:30", 1, "Carer", 8, "#3d6b74", "#DEEAEC", "#AECBD1"],
  ["lo2", "lodge", "Lodge Late", "14:30 – 22:00", 1, "Carer", 7, "#5b8f9a", "#E1EAEC", "#B9D2D7"],
];

// One FULL week per staffer, Mon..Sun - every cell filled (demo grid). Each
// day covers every template at or above its required headcount, so every band
// reads "n / n" (Grace + Thang are Carers so the Lodge shifts count to HCA).
const WEEK: Record<string, (string | null)[]> = {
  "st-aroha": ["sh2", "sh2", "sh2", "sh2", "sh2", "sh4", "sh4"],
  "st-david": ["sh4", "sh4", "sh4", "sh2", "sh2", "sh2", "sh2"],
  "st-priya": ["sh2", "sh4", "sh2", "sh4", "sh4", "sh4", "sh2"],
  "st-mere": ["sh6", "sh6", "sh6", "sh6", "sh6", "sh6", "sh6"],
  "st-tomasi": ["sh1", "sh1", "sh1", "sh1", "sh5", "sh5", "sh5"],
  "st-hong": ["sh1", "sh3", "sh1", "sh1", "sh1", "sh1", "sh3"],
  "st-candy": ["sh5", "sh5", "sh5", "sh5", "sh1", "sh1", "sh1"],
  "st-lam": ["sh3", "sh1", "sh3", "sh3", "sh3", "sh3", "sh1"],
  "st-grace": ["lo1", "lo1", "lo1", "lo1", "lo1", "lo1", "lo1"],
  "st-thang": ["lo2", "lo2", "lo2", "lo2", "lo2", "lo2", "lo2"],
};
// Wesley on-call per weekday.
const ON_CALL = ["st-mere", "st-aroha", "st-david", "st-mere", "st-priya", "st-aroha", "st-david"];

/** Monday..Sunday (YYYY-MM-DD) of the current week in Pacific/Auckland. */
function currentAucklandWeek(): string[] {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Pacific/Auckland" }).format(new Date());
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); // back to Monday
  return Array.from({ length: 7 }, (_, i) => {
    const x = new Date(d);
    x.setUTCDate(d.getUTCDate() + i);
    return x.toISOString().slice(0, 10);
  });
}

export function seedStaffAndRoster(tables: Map<string, Row[]>, now: string): void {
  tables.set("role_groups", ROLE_GROUPS.map((g) => ({ ...g })));
  tables.set("staff_roles", ROLES.map(([name, group_id, color, tint, hourly_rate], i) => ({
    building_id: B, name, group_id, color, tint, hourly_rate, sort_order: i,
  })));
  tables.set("staff", STAFF.map(([id, name, role, initials, color, contract, hours, phone, start_label, annual, taken]) => ({
    id, building_id: B, name, preferred_name: null, role, roles: [role], initials, color, status: "Active",
    contract, hours, phone, start_label, annual, taken, sick: 5, sick_taken: 0,
    visa_type: null, visa_expiry: null, roster_group_id: null, created_at: now,
  })));
  tables.set("shift_templates", SHIFTS.map(([id, building_id, name, time_label, req, role, paid_hours, color, tint, border]) => ({
    id, building_id, name, time_label, req, filled: req, role, paid_hours, color, tint, border,
  })));

  const days = currentAucklandWeek();
  tables.set("roster_shifts", Object.entries(WEEK).flatMap(([staff_id, week]) =>
    week.flatMap((shift_id, i) => (shift_id ? [{
      // Rows belong to the staffer's home (Wesley) even for Lodge templates.
      id: crypto.randomUUID(), building_id: B, staff_id, shift_date: days[i], shift_id, note: null, created_at: now,
    }] : []))));
  tables.set("roster_on_call", ON_CALL.map((staff_id, i) => ({
    id: crypto.randomUUID(), building_id: B, on_call_date: days[i], staff_id, created_at: now,
  })));
}
