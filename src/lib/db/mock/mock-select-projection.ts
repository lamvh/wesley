// Parses a PostgREST-style select string ("id,name,stock_levels(qty_now)") and
// projects in-memory rows onto it, resolving one-level-or-deeper embeds by
// foreign-key naming convention (see EMBED_FK for exceptions).
import { getTable, type Row } from "./mock-store";
import { EMBED_FK, primaryKey } from "./mock-table-keys";

type Field = { col: string } | { rel: string; children: Field[] };

/** Splits on commas that are not inside parentheses. */
function splitTopLevel(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of s) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur);
  return out.map((p) => p.trim()).filter(Boolean);
}

export function parseSelect(select: string | undefined): Field[] {
  if (!select || select.trim() === "*") return [{ col: "*" }];
  return splitTopLevel(select).map((part) => {
    const open = part.indexOf("(");
    if (open === -1) return { col: part.split(":").pop()!.trim() };
    const rel = part.slice(0, open).split(":").pop()!.split("!")[0].trim();
    return { rel, children: parseSelect(part.slice(open + 1, part.lastIndexOf(")"))) };
  });
}

function singular(name: string): string {
  if (name.endsWith("ies")) return `${name.slice(0, -3)}y`;
  if (name.endsWith("s")) return name.slice(0, -1);
  return name;
}

// Forward FK (row.<rel>_id → rel.id) yields one object; otherwise reverse FK
// (rel.<table>_id → row.id) yields an array, matching PostgREST semantics.
function resolveEmbed(table: string, row: Row, rel: string, children: Field[]): unknown {
  const fk = EMBED_FK[table]?.[rel] ?? `${singular(rel)}_id`;
  const relRows = getTable(rel);
  if (fk in row) {
    if (row[fk] == null) return null;
    const relPk = primaryKey(rel)[0];
    const hit = relRows.find((r) => r[relPk] === row[fk]);
    return hit ? projectRow(rel, hit, children) : null;
  }
  const back = `${singular(table)}_id`;
  const ownPk = primaryKey(table)[0];
  return relRows.filter((r) => r[back] === row[ownPk]).map((r) => projectRow(rel, r, children));
}

export function projectRow(table: string, row: Row, fields: Field[]): Row {
  const out: Row = {};
  for (const f of fields) {
    if ("col" in f) {
      if (f.col === "*") Object.assign(out, row);
      else out[f.col] = row[f.col] ?? null;
    } else {
      out[f.rel] = resolveEmbed(table, row, f.rel, f.children);
    }
  }
  return out;
}
