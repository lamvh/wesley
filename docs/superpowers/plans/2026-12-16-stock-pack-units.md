# Stock Pack Units Implementation Plan

> **For agentic workers:** execute inline, task by task. Steps use checkboxes.

**Goal:** receive stock by the bag, issue it by the piece, with exact balances.
**Architecture:** quantities are stored in the smallest unit; `stock_movements.unit_factor` remembers how many of those one entered unit was. Pure conversion/format helpers live in `src/lib/stock-pack.ts`; switching an item to packs is one DB transaction.
**Spec:** `docs/superpowers/specs/2026-12-16-stock-pack-units-design.md`

## Global constraints
- No commits or branches. Back up stock tables before touching the live DB.
- Items without a pack size behave exactly as before; currently deployed code keeps working after the migration.

## Review focus
- Form left open while the item's units change: refused, never misread.
- Pack size changed 16 → 12: piece count unchanged.
- Undo after conversion restores the exact count.
- Removing a pack size with loose pieces recorded: refused.
- Renaming/removing a unit used only as the small unit: carried over / refused.

## Tasks
- [x] 1. `src/lib/stock-pack.ts` + `scripts/db/verify-stock-pack.mts`: `formatStockQty(qty, pack)`, `onHandInPacks(product)`, `wholeUnitFor(qty, pack)`, `parsePackWording(unit, units)`.
- [x] 2. Migration `20261216100000_stock_pack_units.sql`: `products.pack_size/small_unit`, `stock_movements.unit_factor`, `record_stock_movement(+p_unit_factor default 1)`, `set_product_pack(...)`. Mirror in the mock DB. Test on a throwaway local Postgres.
- [x] 3. Data + actions: `getProducts`, movement mapping, `saveProduct`, `recordMovement`, units rename/delete, dashboard low stock.
- [x] 4. UI: item form pack fields, in/out unit toggle, row, history, ledger, order tab.
- [x] 5. Live stock tables backed up, tsc/eslint, browser check in demo mode, docs + master plan.
- [ ] 6. Apply the migration to the live DB (blocked: `SUPABASE_DB_URL` uses the IPv6-only direct host; needs the Session pooler URL). Deploy the code only after this.
