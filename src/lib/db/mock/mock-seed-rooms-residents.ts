// Demo seed for the rooms / residents screens: 30 rooms (20 Wesley, 10 The
// Lodge) and 30 residents, one per room, so every room reads Occupied. Values
// are fictional but shaped like production rows (see supabase/migrations/20261216000000_init.sql).
import type { Row } from "./mock-store";

// [building, room nums, tier per room (cycled)]
const ROOM_PLAN: [string, string[], string[]][] = [
  ["wesley",
    ["101", "102", "103", "104", "105", "106", "107", "108", "109", "110",
     "201", "202", "203", "204", "205", "206", "207", "208", "209", "210"],
    ["Normal", "Normal", "Premium", "Normal", "VIP"]],
  ["lodge", ["L1", "L2", "L3", "L4", "L5", "L6", "L7", "L8", "L9", "L10"], ["Normal", "Premium"]],
];

// [name, preferred name, gender, dob]
const PEOPLE: [string, string, string, string][] = [
  ["Margaret Wilson", "Peggy", "Female", "1938-03-14"],
  ["John Thompson", "Jack", "Male", "1935-11-02"],
  ["Mere Tuhoe", "", "Female", "1941-06-21"],
  ["Robert Clarke", "Bob", "Male", "1933-01-09"],
  ["Elizabeth Brown", "Betty", "Female", "1940-08-30"],
  ["Hemi Walker", "", "Male", "1944-04-17"],
  ["Dorothy Smith", "Dot", "Female", "1936-12-05"],
  ["William Taylor", "Bill", "Male", "1939-02-26"],
  ["Ana Fonoti", "", "Female", "1945-09-11"],
  ["George Anderson", "", "Male", "1932-07-19"],
  ["Joan Martin", "", "Female", "1937-05-03"],
  ["Wei Chen", "", "Male", "1942-10-28"],
  ["Patricia Hall", "Pat", "Female", "1943-01-15"],
  ["Rangi Parata", "", "Male", "1940-03-08"],
  ["Shirley Young", "", "Female", "1934-11-23"],
  ["Kenneth King", "Ken", "Male", "1938-06-12"],
  ["Barbara Wright", "Barb", "Female", "1941-04-01"],
  ["Sione Latu", "", "Male", "1946-08-14"],
  ["Valerie Scott", "Val", "Female", "1939-12-29"],
  ["Peter Green", "", "Male", "1936-02-07"],
  ["Noeline Baker", "", "Female", "1935-07-22"],
  ["Raj Patel", "", "Male", "1943-05-16"],
  ["Gwen Adams", "", "Female", "1931-09-04"],
  ["Murray Nelson", "", "Male", "1940-10-10"],
  ["Hine Rāwiri", "", "Female", "1944-01-27"],
  ["Colin Carter", "", "Male", "1937-03-31"],
  ["Beverley Mitchell", "Bev", "Female", "1942-06-08"],
  ["Ian Roberts", "", "Male", "1934-12-18"],
  ["Lorraine Turner", "", "Female", "1938-08-25"],
  ["Trevor Phillips", "", "Male", "1941-11-13"],
];

const DIETS = ["Regular", "Soft", "Diabetic", "Minced & moist", "Vegetarian", "Gluten free"];
const MOBILITY = ["Independent", "Walking stick", "Walking frame", "Wheelchair", "Hoist, 2 assist"];
const GPS = ["Dr Sarah Lee", "Dr Mark Patel", "Dr Aroha Kingi"];
const FLAGS = [[], ["Falls watch"], ["Diabetic"], ["Hard of hearing"], [], ["Allergy: penicillin"], ["Falls watch", "Dementia"]];
const GROUPS = ["Rest home", "Hospital", "Dementia"];
const COLORS = ["#6E875E", "#8a6ba3", "#b06a5a", "#5b8f9a", "#BE7350", "#3d6b74", "#a3586b", "#4f6fa8"];

const initialsOf = (name: string) => name.split(/\s+/).map((p) => p[0]).join("").slice(0, 2).toUpperCase();
const slugOf = (name: string) =>
  name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-");

/** Whole years between dob and today. */
function ageOf(dob: string): number {
  const d = new Date(dob);
  const now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  if (now.getMonth() < d.getMonth() || (now.getMonth() === d.getMonth() && now.getDate() < d.getDate())) age--;
  return age;
}

export function seedRoomsAndResidents(tables: Map<string, Row[]>, now: string): void {
  const rooms: Row[] = [];
  for (const [building_id, nums, tiers] of ROOM_PLAN) {
    nums.forEach((num, i) => rooms.push({
      building_id, num, status: "Occupied", tier: tiers[i % tiers.length], note: null, sort_order: i,
    }));
  }
  tables.set("rooms", rooms);

  tables.set("residents", PEOPLE.map(([name, pref, gender, dob], i) => {
    const room = rooms[i];
    // Admissions spread over the last ~3 years, oldest first.
    const admitted = new Date(Date.UTC(2023, 11, 1 + i * 35)).toISOString().slice(0, 10);
    return {
      id: crypto.randomUUID(), slug: slugOf(name), building_id: room.building_id, name, pref: pref || null, room: room.num,
      age: ageOf(dob), dob, gender, diet: DIETS[i % DIETS.length], mobility: MOBILITY[i % MOBILITY.length],
      gp: GPS[i % GPS.length], avatar: initialsOf(name), color: COLORS[i % COLORS.length],
      note: null, flags: FLAGS[i % FLAGS.length], admitted_on: admitted,
      nhi: `ZAB${String(1000 + i * 37).padStart(4, "0")}`, // ^[A-Z]{3}[0-9]{3}[0-9A-Z]$
      resident_group: GROUPS[i % GROUPS.length], phone: null,
      // Stagger created_at so the list keeps admission order.
      created_at: new Date(Date.parse(now) - (PEOPLE.length - i) * 60_000).toISOString(),
    };
  }));
}
