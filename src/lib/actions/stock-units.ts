"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/db/server";

// Add / rename / remove the units stock items are counted in. Items store the
// unit's name, so a rename is carried over to them here; past movements keep
// the wording they were recorded with.

export interface UnitResult {
  error?: string;
  /** The name as stored (an existing unit's own spelling when merging). */
  name?: string;
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

async function listUnits(supabase: Awaited<ReturnType<typeof createClient>>): Promise<string[]> {
  const { data, error } = await supabase.from("stock_units").select("name");
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => r.name as string);
}

function cleanName(raw: string): string | null {
  const name = String(raw ?? "").trim().replace(/\s+/g, " ");
  return name && name.length <= 30 ? name : null;
}

export async function addUnit(rawName: string): Promise<UnitResult> {
  const name = cleanName(rawName);
  if (!name) return { error: "Enter a unit name (up to 30 characters)." };
  const supabase = await createClient();
  const existing = (await listUnits(supabase)).find((u) => same(u, name));
  if (existing) return { error: `"${existing}" already exists.` };
  const { error } = await supabase.from("stock_units").insert({ name });
  if (error) return { error: error.message };
  revalidatePath("/portal/stock");
  return { name };
}

/** Renames a unit on the list and on every item using it. Renaming to a unit
 *  that already exists merges the two. */
export async function renameUnit(from: string, rawName: string): Promise<UnitResult> {
  const name = cleanName(rawName);
  if (!name) return { error: "Enter a unit name (up to 30 characters)." };
  const supabase = await createClient();
  const target = (await listUnits(supabase)).find((u) => u !== from && same(u, name));
  if (target) {
    // "1 bag = 10 pack" can't survive merging pack into bag.
    const { data: packed, error } = await supabase.from("products").select("name,unit,small_unit").in("unit", [from, target]);
    if (error) return { error: error.message };
    const clash = (packed ?? []).find((p) => p.small_unit !== p.unit && (p.small_unit === from || p.small_unit === target));
    if (clash) return { error: `"${clash.name}" uses both "${from}" and "${target}", so they can't be merged.` };
  } else {
    const { error } = await supabase.from("stock_units").update({ name }).eq("name", from);
    if (error) return { error: error.message };
  }
  const { error: moveError } = await supabase.from("products").update({ unit: target ?? name }).eq("unit", from);
  if (moveError) return { error: moveError.message };
  const { error: smallError } = await supabase.from("products").update({ small_unit: target ?? name }).eq("small_unit", from);
  if (smallError) return { error: smallError.message };
  if (target) {
    const { error } = await supabase.from("stock_units").delete().eq("name", from);
    if (error) return { error: error.message };
  }
  revalidatePath("/portal/stock");
  return { name: target ?? name };
}

export async function deleteUnit(name: string): Promise<UnitResult> {
  const supabase = await createClient();
  const { data: used, error: usedError } = await supabase.from("products").select("id").eq("unit", name);
  if (usedError) return { error: usedError.message };
  const { data: usedSmall, error: smallError } = await supabase.from("products").select("id").eq("small_unit", name);
  if (smallError) return { error: smallError.message };
  const count = (used?.length ?? 0) + (usedSmall?.length ?? 0);
  if (count) return { error: `"${name}" is used by ${count} item(s). Rename it to another unit instead.` };
  const { error } = await supabase.from("stock_units").delete().eq("name", name);
  if (error) return { error: error.message };
  revalidatePath("/portal/stock");
  return {};
}
