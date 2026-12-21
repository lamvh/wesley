# Stock & supplies

- **Route:** `/portal/stock` - `app/portal/stock/page.tsx`
- **Section:** Portal · **Access:** all staff
- **Render:** RSC page fetches DB data (demo: in-memory mock) → client `StockView` (tabs, forms, cart are stateful)

## Purpose
Track inventory, log stock movements, place provider orders, and manage supplier relationships - for the **active building** (`wesley`, constant this phase). Four tabs: **Inventory**, **Stock in/out**, **Place order**, **Providers**.

## Two stores - Medical care / General use (2026-12-14)
Stock is split into **Kho Medical care** (Clinical & PPE, Continence, care consumables) and **Kho General use** (Kitchen & Nutrition, Housekeeping, everyday). Each product belongs to exactly one store (`products.store` = `medical` | `general`, schema in `supabase/migrations/20261216000000_init.sql`; constants in `src/lib/stock-stores.ts`).

- **Store switcher** (`stock-store-switcher.tsx`) sits under the header: two cards showing item count + "n below par" per store. Default = Medical care.
- The screen shows **one store at a time**: `StockView` scopes `products` → `movements` (by product) → `orders` (lines of this store's products; orders left empty are hidden) before anything renders, so every tab, KPI, picker and the order cart only see the active store.
- Switching store **clears the order draft** (a cart belongs to the store it was built in).
- Add/edit item form has a **Store** select; new items default to the store on screen, with category defaulting to that store's main category (Medical → Clinical & PPE, General → Housekeeping).
- **Providers are shared** across both stores.

## Layout
Header (title + `{building} · Kho {store}` sub + tab-specific action button) → store switcher → pill tabs → active tab body.

## Sections & components
| Tab | Component | Notes |
|-----|-----------|-------|
| Header | inline | sub = `{active building} · Kho {store} · inventory, stock in/out, ordering & providers`; action button swaps per tab (`+ Add item` / `View inventory` / `Auto-fill reorder` / `+ Add provider`) |
| Inventory | `inventory-tab` + `stock-group` + `stock-item-row` | **Editable** catalog. One toolbar: search, category select, status filters that double as counts (All / Low / Reorder / Out). Compact rows: photo, name, note/description, qty, **+ In / − Out** (+/− on phones), edit; par bar, provider and price only once recorded. Clicking anywhere else on a row opens the item |
| In/out | `movements-tab` + `movement-log` | Movement **ledger** at full width: search, All/In/Out filter, 7-day totals, 50 rows at a time (up to the latest 1000), stacked cards on phones. Undo reverses the balance and removes the entry |
| Place order | `order-tab` + `qty-stepper` | Left: product rows with price, on-hand/par, −/qty/+ stepper. Right (sticky): order draft grouped **by provider** (separate POs), subtotals, total, Place order / Clear draft - **persists** to Supabase |
| Providers | `providers-tab` | Provider **CRUD** cards (avatar, category, Preferred/Approved, lead time / terms / email / phone, edit/delete, "New order from {name}" → order tab) |

Shared modals (owned by `StockView`): `stock-item-form` (add/edit product), `provider-form` (add/edit provider), `item-history-modal` (the opened item: in/out buttons, `product-details` with photo, note and description, Edit/Remove, then movement history via `getItemHistory`), `confirm-delete-modal` (products, providers, movements all route through one confirm dialog).

## Data flow
RSC `page.tsx` calls `src/lib/data/stock.ts` (`getProviders`, `getProducts`, `getMovements`, `getOrders`) and passes the results into `<StockView>` as props - no client-side fetching for initial load. Writes go through Server Actions in `src/lib/actions/stock.ts`:

- `saveProduct` / `deleteProduct` - upsert/delete `products` incl. `store` (+ `stock_levels` on save).
- `saveProvider` / `deleteProvider` - upsert/delete `providers`.
- `recordMovement` / `deleteMovement` - call the `record_stock_movement` / `delete_stock_movement` RPCs (atomic: adjust `stock_levels.qty_now` + append/remove the `stock_movements` ledger row in one transaction).
- `placeOrder` - splits the draft cart by `products.provider_id` into one `orders` row per provider (`status: "placed"`) + `order_lines`.
- `getItemHistory` - thin wrapper around `getMovementsForProduct` for the history modal.

All actions `revalidatePath("/portal/stock")` on success. RLS: `{table}_read`/`{table}_write` policies, authenticated-only (see `docs/03-data-model.md`).

## Recording stock in/out
`record-movement-modal` (+ `dest-rows`, `search-select`) opens from the page header (blank item), any inventory row or the opened item (item filled in). It previews the resulting balance, blocks issuing more than is on hand, and "Save & next item" keeps direction and date for the next entry. Bottom sheet on phones.

Every on-hand change is in the ledger with its actor: stock in, stock out, a new item's opening stock, and a corrected count - from the item form or the **Adjust count** mode below (shown as "Adjusted", note `Count corrected: 3 → 10 · reason`). `saveProduct` never writes `stock_levels` directly, and skips the count when the form's value was not touched. Both corrections go through `recordCountCorrection` (`lib/stock-count-correction.ts`).

## Adjust count (stocktake) (2026-12-21)
The record window has a third mode, **Adjust count**, next to Stock in / Stock out; the opened item also has an **Adjust count (stocktake)** button. Staff enter what is actually on the shelf (whole packs + loose pieces when the item has a pack size, `adjust-count-fields`), see the difference (`+2 box · recorded as Adjusted`) and pick or type a **Reason** (Stocktake, Damaged, Expired, Lost / missing, plus reasons used before).

- Saved by `adjustStockCount` (`lib/actions/stock-adjust.ts`, reached through `recordMovement` with `dir = adjust`). The difference is taken from the balance **at save time**, not as the window showed it, so stock moved meanwhile is not counted twice. A count equal to on-hand is refused (nothing to adjust).
- Stored as an ordinary in/out movement noted `Count corrected: before → after · reason` (`lib/stock-adjustment.ts`), so the ledger and item history label it **Adjusted**, it can be undone like any entry, and no schema change was needed.
- "Save & next item" keeps the mode, so a stocktake can go item by item.

## Suggested values (2026-12-21)
The record window offers quick-pick chips for fields staff fill again and again, learnt from the ledger (`lib/stock-suggestions.ts`, all stores, newest 1000 movements; most used first, ties to most recent, case-insensitive):

| Field | Suggestions |
|---|---|
| Received by (out) | 4 most frequent receivers as chips, up to 6 in type-ahead (`<datalist>`) |
| Issue to (out) | the item's 4 most frequent destinations; picking one fills the first empty row (matched back to the room register) |
| Provider (in) | pre-selected: the item's last delivery provider, else its catalogue provider (only if it still exists) |
| Unit price (in) | `$x last` (last delivery, same unit) and `$y list` (catalogue price, pack unit) |
| Note (in / out) | the 4 most used notes for that direction (system notes like adjustments and "Opening stock" excluded) |
| Reason (adjust) | reasons used before, then the defaults, 6 max |

Chips live in `suggestion-chips`; the window is split into `record-mode-toggle`, `record-item-picker`, `stock-in-fields`, `stock-out-fields` (+ `use-dest-rows`), `adjust-count-fields`, `record-movement-footer`.

## Item details
`products.code` is the supplier's item number printed on packing slips (USL "Item No.", e.g. `10155`). Edited in the item form ("Code"), shown on the row as `#10155`, and searchable in Inventory and the in/out item picker. One code per item per home.

`products.note`, `description` and `link_url` are optional and edited in the item form. `link_url` is the address of the **product photo** (`Product.imageUrl`; http/https only, checked in `saveProduct` and by the DB). `product-image` shows it on the row, in the opened item, while recording and as a live preview in the form; a missing or broken address shows a neutral box. Search covers notes and descriptions.

## Units
`stock_units` is the managed list (box, bag, bottle…), shared by both stores and unique ignoring case. `units-modal` opens from the **Units** button or the item form; actions live in `lib/actions/stock-units.ts`. Items store the unit's name, so a rename also updates every item using it, and renaming to an existing unit merges the two. A unit in use can't be removed. Past movements keep the wording they were recorded with.

## Pack sizes (receive by the bag, issue by the piece)
An item may set `pack_size` + `small_unit` ("1 bag = 16 pcs"), edited in `unit-and-count-fields`. Conversions and the "4 bag + 13 pcs" format live in `lib/stock-pack.ts` (checked by `scripts/db/verify-stock-pack.mts`).

- On-hand and ledger quantities are stored in the **small** unit. Par, price and orders stay per bag; low/reorder compares on-hand ÷ pack size with par, and auto-fill rounds up to whole bags.
- Stock in/out shows a unit toggle (`unit-toggle`): bag by default for in, small unit for out. The ledger keeps the unit as entered (`stock_movements.unit_factor`). An entry whose unit no longer belongs to the item is refused.
- First time a pack size is set, the user says whether the numbers so far counted bags or pieces; balance and history are converted together by the `set_product_pack` RPC. Existing items are never converted in bulk.
- Changing the size keeps the piece count. Removing it is refused once anything was counted in pieces.

## Phones
- `stock-search-toolbar` (Inventory, In/out, Order): the search box and filters stick to the top up to 860px, jump there on focus and filter 200 ms after typing pauses. Search ignores accents and word order (`lib/search-text.ts`). Inventory search also links to matches in the other store. While the box has focus (`<html data-searching>`) the filters, action bar and portal tab bar are hidden, because an open keyboard leaves only ~370px; they return 300 ms after focus leaves.
- `phone-action-bar`: Stock in/out, or the order total with "Review order", pinned above the tab bar below 640px. Stock has its own tab in the portal tab bar.
- Item, provider, in/out and item detail windows are bottom sheets; forms keep Save in view. Order quantities can be typed.

## Variants & states (client)
- `store` ∈ {medical, general}; `tab` ∈ {inventory, movements, order, providers}; `cart: Record<productId, qty>`; `orderPlaced`.
- Item/provider forms: add mode (`editProduct`/`editProvider` = null) vs edit mode (populated).
- Order draft: empty state / grouped-by-provider list / success state (after Place order clears the cart).
- Inventory row highlights + stock label colored by low/reorder threshold (`stockLevel`).

## Interactions
- `setCartQty(id, qty)`, `autoFillReorder()` (tops every below-par product to par), `placeCartOrder()` (calls `placeOrder` action, clears cart → success state), `clearCart()`.
- Tab switch + provider "New order" button switch tabs. Header action button dispatches per active tab.
- Record-movement modal remounts (key bump) per entry so its fields start fresh.

## Pickers (Stock in/out)
`search-select.tsx` is a small type-to-filter combobox used where a plain `<select>` stopped scaling. The visible input carries no `name` - the committed value posts through a hidden input - so what the user reads (a label) and what the form sends (an id) can differ.

- **Item** - 35 products; supplier code is searchable but not shown. Must resolve to a product id.
- **Destination** - room and resident used to be two free-text boxes; they are one picker now (`allowFreeText`). Options come from `buildRoomDestOptions()` (`lib/stock-dest-options.ts`) over the real register: one per occupant plus one per empty room, keyed `(building, room, occupant)` because room numbers repeat across the homes and The Lodge's 10B holds two people. Typing "12" or "Ian" finds the same row and picking it fills room **and** resident together, so a resident can no longer be filed against the wrong room. Destinations outside the register (the kitchens, laundry) are still accepted as typed text.

Both homes are offered, since both draw on this store, but only the other home is labelled - `MovementDest.home` is set for non-Wesley rooms only, and the movement log renders it on the same rule, so the picker's label and the stored ledger row cannot drift. `recordMovement` rebuilds each dest field by field rather than spreading the posted object, since it lands in a `jsonb` column straight from the client.

## Tokens
Provider colors are **data** (inline style on avatar/badge, sanctioned). Stock status via `stockLevel().swatch`. Active tab `bg-navy-deep text-cream`; order-draft header `bg-navy-deep`; Place order button `bg-navy`; KPI/total numbers `font-serif`. Progress-bar width computed inline (sanctioned).

## Definition of Done
All four tabs render live Supabase data; inventory add/edit/delete persist; stock in/out movements adjust `stock_levels.qty_now` atomically and are reversible (delete restores the balance); Place order persists an `orders` + `order_lines` row per provider; provider CRUD persists; `tsc`/`lint`/`build` clean.

## History
The former **Activity** tab (client-only action log, `stock-activity-tab.tsx` + `StockActivityEntry`/`StockActionKind` types) was removed - its audit-trail role is now covered by the persisted **Stock in/out** movement ledger, which is real (reversible, Supabase-backed) rather than a mock ephemeral log.

## Catalogue data
The demo catalogue (12 products, 4 providers) was replaced by the home's real CliffyHill stocktake: `scripts/db/emit-cliffyhill-stock-seed-sql.mts` → `supabase/seed/0009_cliffyhill_stock.sql`. 35 products, one provider (`cliffyhill`), `building_id = 'wesley'`. The emitter refuses to write SQL if the source fails its checks (per-row field count, duplicate ids, row count reconciling against the 39-row sheet, GST arithmetic) and **reports - never silently fixes** - anything it had to repair: negative on-hand clamped to 0, missing prices stored as 0.00, missing supplier codes replaced by name-derived ids.

Two things in the catalogue are not the home's numbers and should be treated as provisional: **par levels** (derived from qty, see `docs/03-data-model.md`) and the **8 products priced 0.00**, which cannot be ordered until the home supplies a price. `src/lib/mock-data/stock-catalog.ts` still holds the old demo catalogue but nothing imports it - the screen reads Supabase only.

## Data model
See `docs/03-data-model.md` → "Stock, providers & ordering" for the live schema (`providers`, `products`, `stock_levels`, `stock_movements`, `orders`, `order_lines`), RLS, and RPCs.
