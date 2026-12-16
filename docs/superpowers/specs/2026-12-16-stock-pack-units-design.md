# Stock pack units - design

Status: approved 2026-12-16.

**Why:** stock arrives by the bag but is issued by the piece. Each item must remember how many pieces a bag holds, so staff never convert by hand.

**Goals:** receive by bag, issue by piece (or either way round); exact balances; items without a pack size behave as before.
**Non-goals:** more than two unit levels, tracking individual opened bags, bulk conversion of existing items.
**Must not:** silently reinterpret existing counts (some look like they were already counted in pieces).

## Approaches
1. **Store on-hand in the smallest unit, show both (picked).** Integers, exact.
2. Store bags as decimals. Rejected: 1/12 bag drifts through rounding.
3. Bag and piece as two items. Rejected: someone must "open" bags by hand.

## Design
- Item: `unit` (bag) plus optional `pack_size` (16) and `small_unit` (pcs), both set or both empty.
- `stock_levels.qty_now`, `stock_movements.qty` / `after_qty` and `dests[].qty` are in the smallest unit.
- Movements also keep the quantity and unit as entered; history shows those, Undo uses `qty`.
- Par, price and orders stay per bag. Low/reorder compares on-hand / pack size with par.
- In/out modal: unit toggle, default bag for in and piece for out. Balance preview in both units.
- On-hand display: `4 bag + 13 pcs`.
- Item form: "1 bag = [16] [pcs]", prefilled from old wording such as `bag of 16`. First time a pack size is saved, the user says whether the current count is in bags or pieces; bags converts the balance and that item's history in one transaction.
- Changing a pack size later leaves the piece count alone.

## Builder's calls
Removing a pack size, count correction inputs, helper and column names.
