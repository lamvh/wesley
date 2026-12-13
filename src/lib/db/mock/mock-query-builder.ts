// Chainable, awaitable query builder over the in-memory tables. Implements the
// subset of the supabase-js PostgREST API this app uses (select/insert/update/
// upsert/delete + eq/neq/gt/gte/lt/lte/is/in/not/or/contains/match, order,
// limit, single/maybeSingle) and returns the same { data, error } shape, so the
// data/action layers run unchanged until the real AWS database replaces it.
import { getTable, newId, type Row } from "./mock-store";
import { primaryKey, UNIQUE_KEYS, usesGeneratedId } from "./mock-table-keys";
import { parseSelect, projectRow } from "./mock-select-projection";

export interface MockError {
  message: string;
  code?: string;
}
/** Result of an awaited query. Rows are `any` (like un-generated supabase-js):
 *  D = any[] for lists, any after single()/maybeSingle(). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- rpc results are untyped like un-generated supabase-js
export type MockResult<D = any> = { data: D | null; error: MockError | null; count?: number | null };

type Op = "select" | "insert" | "update" | "upsert" | "delete";
type Predicate = (row: Row) => boolean;

// Postgres citext columns compare case-insensitively.
const CITEXT = new Set(["username", "email"]);

function same(col: string, a: unknown, b: unknown): boolean {
  if (CITEXT.has(col) && typeof a === "string" && typeof b === "string") {
    return a.toLowerCase() === b.toLowerCase();
  }
  return a === b;
}

function cmp(a: unknown, b: unknown): number {
  if (a == null && b == null) return 0;
  if (a == null) return 1; // nulls last
  if (b == null) return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
}

function parseLiteral(v: string): unknown {
  if (v === "null") return null;
  if (v === "true") return true;
  if (v === "false") return false;
  return v;
}

function makePredicate(col: string, op: string, value: unknown): Predicate {
  switch (op) {
    case "eq": return (r) => same(col, r[col], value);
    case "neq": return (r) => !same(col, r[col], value);
    case "gt": return (r) => r[col] != null && cmp(r[col], value) > 0;
    case "gte": return (r) => r[col] != null && cmp(r[col], value) >= 0;
    case "lt": return (r) => r[col] != null && cmp(r[col], value) < 0;
    case "lte": return (r) => r[col] != null && cmp(r[col], value) <= 0;
    case "is": return (r) => (value === null ? r[col] == null : r[col] === value);
    case "in": return (r) => (value as unknown[]).some((v) => same(col, r[col], v));
    case "contains":
      return (r) => Array.isArray(r[col]) && (value as unknown[]).every((v) => r[col].includes(v));
    default: throw new Error(`mock db: unsupported filter operator "${op}"`);
  }
}

function keyOf(row: Row, cols: string[]): string {
  return JSON.stringify(cols.map((c) => (CITEXT.has(c) && typeof row[c] === "string" ? row[c].toLowerCase() : row[c])));
}

// A key with any null column never conflicts (Postgres unique semantics).
function hasNull(row: Row, cols: string[]): boolean {
  return cols.some((c) => row[c] == null);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- see MockResult
export class MockQueryBuilder<D = any[]> implements PromiseLike<MockResult<D>> {
  private op: Op = "select";
  private filters: Predicate[] = [];
  private orders: { col: string; ascending: boolean }[] = [];
  private max: number | null = null;
  private mode: "many" | "single" | "maybeSingle" = "many";
  private returning: string | null = null;
  private payload: Row[] = [];
  private patch: Row = {};
  private onConflict: string[] | null = null;
  private ignoreDuplicates = false;

  constructor(private readonly table: string) {}

  // ── verbs ────────────────────────────────────────────────
  /** Read columns, or - chained after a write - the columns to return. */
  select(columns = "*"): this {
    this.returning = columns;
    return this;
  }
  insert(rows: Row | Row[]): this {
    this.op = "insert";
    this.payload = Array.isArray(rows) ? rows : [rows];
    return this;
  }
  upsert(rows: Row | Row[], opts?: { onConflict?: string; ignoreDuplicates?: boolean }): this {
    this.op = "upsert";
    this.payload = Array.isArray(rows) ? rows : [rows];
    this.onConflict = opts?.onConflict ? opts.onConflict.split(",").map((s) => s.trim()) : null;
    this.ignoreDuplicates = !!opts?.ignoreDuplicates;
    return this;
  }
  update(patch: Row): this {
    this.op = "update";
    this.patch = patch;
    return this;
  }
  delete(): this {
    this.op = "delete";
    return this;
  }

  // ── filters ──────────────────────────────────────────────
  eq(col: string, v: unknown) { this.filters.push(makePredicate(col, "eq", v)); return this; }
  neq(col: string, v: unknown) { this.filters.push(makePredicate(col, "neq", v)); return this; }
  gt(col: string, v: unknown) { this.filters.push(makePredicate(col, "gt", v)); return this; }
  gte(col: string, v: unknown) { this.filters.push(makePredicate(col, "gte", v)); return this; }
  lt(col: string, v: unknown) { this.filters.push(makePredicate(col, "lt", v)); return this; }
  lte(col: string, v: unknown) { this.filters.push(makePredicate(col, "lte", v)); return this; }
  is(col: string, v: unknown) { this.filters.push(makePredicate(col, "is", v)); return this; }
  in(col: string, v: unknown[]) { this.filters.push(makePredicate(col, "in", v)); return this; }
  contains(col: string, v: unknown[]) { this.filters.push(makePredicate(col, "contains", v)); return this; }
  match(obj: Row) {
    for (const [k, v] of Object.entries(obj)) this.eq(k, v);
    return this;
  }
  filter(col: string, op: string, v: unknown) { this.filters.push(makePredicate(col, op, v)); return this; }
  not(col: string, op: string, v: unknown) {
    const p = makePredicate(col, op, v);
    this.filters.push((r) => !p(r));
    return this;
  }
  /** PostgREST "a.op.v,b.op.v" - any clause may match. */
  or(expr: string) {
    const clauses = expr.split(",").map((c) => {
      const [col, op, ...rest] = c.trim().split(".");
      return makePredicate(col, op, parseLiteral(rest.join(".")));
    });
    this.filters.push((r) => clauses.some((p) => p(r)));
    return this;
  }

  // ── modifiers ────────────────────────────────────────────
  order(col: string, opts?: { ascending?: boolean }) {
    this.orders.push({ col, ascending: opts?.ascending ?? true });
    return this;
  }
  limit(n: number) { this.max = n; return this; }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- see MockResult
  single(): MockQueryBuilder<any> {
    this.mode = "single";
    return this;
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- see MockResult
  maybeSingle(): MockQueryBuilder<any> {
    this.mode = "maybeSingle";
    return this;
  }

  // ── execution ────────────────────────────────────────────
  then<T1 = MockResult<D>, T2 = never>(
    onfulfilled?: ((value: MockResult<D>) => T1 | PromiseLike<T1>) | null,
    onrejected?: ((reason: unknown) => T2 | PromiseLike<T2>) | null,
  ): PromiseLike<T1 | T2> {
    return Promise.resolve()
      .then(() => this.execute() as MockResult<D>)
      .then(onfulfilled, onrejected);
  }

  private matches(row: Row): boolean {
    return this.filters.every((p) => p(row));
  }

  private conflict(rows: Row[], candidate: Row, self?: Row): MockError | null {
    const keys = [primaryKey(this.table), ...(UNIQUE_KEYS[this.table] ?? [])];
    for (const cols of keys) {
      if (hasNull(candidate, cols)) continue;
      const k = keyOf(candidate, cols);
      if (rows.some((r) => r !== self && !hasNull(r, cols) && keyOf(r, cols) === k)) {
        return { code: "23505", message: `duplicate key value violates unique constraint on ${this.table}(${cols.join(",")})` };
      }
    }
    return null;
  }

  private prepareNew(input: Row): Row {
    const row: Row = { ...input };
    if (usesGeneratedId(this.table) && row.id == null) row.id = newId();
    if (row.created_at === undefined) row.created_at = new Date().toISOString();
    return row;
  }

  private execute(): MockResult {
    const rows = getTable(this.table);
    let affected: Row[] = [];

    switch (this.op) {
      case "select":
        affected = rows.filter((r) => this.matches(r));
        break;
      case "insert":
        for (const input of this.payload) {
          const row = this.prepareNew(input);
          const err = this.conflict(rows, row);
          if (err) return { data: null, error: err };
          rows.push(row);
          affected.push(row);
        }
        break;
      case "upsert": {
        const target = this.onConflict ?? primaryKey(this.table);
        for (const input of this.payload) {
          const existing = hasNull(input, target)
            ? undefined
            : rows.find((r) => keyOf(r, target) === keyOf(input, target));
          if (existing) {
            if (this.ignoreDuplicates) continue;
            Object.assign(existing, input);
            affected.push(existing);
          } else {
            const row = this.prepareNew(input);
            const err = this.conflict(rows, row);
            if (err) return { data: null, error: err };
            rows.push(row);
            affected.push(row);
          }
        }
        break;
      }
      case "update":
        for (const row of rows.filter((r) => this.matches(r))) {
          const next = { ...row, ...this.patch };
          const err = this.conflict(rows, next, row);
          if (err) return { data: null, error: err };
          Object.assign(row, this.patch);
          affected.push(row);
        }
        break;
      case "delete":
        affected = rows.filter((r) => this.matches(r));
        for (const r of affected) rows.splice(rows.indexOf(r), 1);
        break;
    }

    // Writes return no rows unless .select() was chained (supabase-js v2).
    if (this.op !== "select" && this.returning === null) return { data: null, error: null };

    let out = [...affected];
    if (this.orders.length) {
      out.sort((a, b) => {
        for (const o of this.orders) {
          const c = cmp(a[o.col], b[o.col]);
          if (c !== 0) return o.ascending ? c : -c;
        }
        return 0;
      });
    }
    if (this.max != null) out = out.slice(0, this.max);
    const fields = parseSelect(this.returning ?? "*");
    const data = out.map((r) => projectRow(this.table, r, fields));

    if (this.mode === "many") return { data, error: null, count: data.length };
    if (data.length > 1) return { data: null, error: { code: "PGRST116", message: "multiple rows returned" } };
    if (data.length === 0) {
      return this.mode === "maybeSingle"
        ? { data: null, error: null }
        : { data: null, error: { code: "PGRST116", message: "no rows returned" } };
    }
    return { data: data[0], error: null };
  }
}
