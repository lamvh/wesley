# Demo mode - in-memory mock database (2026-12-11)

Supabase is **disconnected**. The database is moving to **AWS** (not wired yet). Until then the app runs on an in-memory mock DB that starts **empty**, so the product can be demoed end to end.

## Login

One seeded super_admin account (home: Wesley), configured in `.env.local` (server-only):

| Env | Default |
|---|---|
| `ADMIN_USERNAME` | `admin` |
| `ADMIN_PASSWORD` | `demo1234` |
| `ADMIN_EMAIL` | `<username>@demo.local` |
| `ADMIN_NAME` | `Demo Admin` |

Login with username **or** email. Env is read when the DB is seeded - after changing it, restart the dev server (or bump `SEED_VERSION`). Existing session cookies stay valid (fixed auth id).

## What starts populated

- The 2 homes (`buildings`: Wesley, The Lodge) and the demo account (`app_users` + its auth user).
- **Staff & roster demo** (`src/lib/db/mock/mock-seed-staff-roster.ts`): 4 role bands (Nurse, HCA, Care Takers, Kitchen) + 6 roles with hourly rates, 10 Wesley staff (3 RN, 6 Carer, 1 Team Leader), 8 shift templates (6 Wesley, 2 Lodge) and **one FULL week of roster** = the current Auckland week Mon–Sun: every staffer has a shift every day (70 shifts), every band meets its daily requirement, plus daily on-call. `/today` therefore shows today's duty board. Next/previous weeks are empty ("Copy last week" works).

- **Rooms & residents** (`src/lib/db/mock/mock-seed-rooms-residents.ts`): 30 rooms (Wesley 101–110, 201–210; The Lodge L1–L10, tiers Normal/Premium/VIP) and 30 fictional residents, one per room (all Occupied), with dob/age, diet, mobility, GP, care flags, group and valid-format NHI (`ZAB…`).

- **Stock** (`src/lib/db/mock/mock-seed-stock.ts`), split into 2 stores: **Medical care** 12 items (Clinical & PPE, Continence) and **General use** 10 items (Kitchen, Housekeeping); ~half below par so reorder alerts show. 4 shared providers, a 14-day in/out ledger (88 movements, issues to seeded residents' rooms) that ends exactly on today's on-hand (seed throws if not), 2 placed orders.

Everything else (forms, site content, leave…) is empty and can be created through the UI.

Screens that were never DB-backed (meal report, activities, family portal, parts of the dashboard) still read static content from `src/lib/mock-data/` - unchanged.

## Behaviour / limits

- Seed is versioned (`SEED_VERSION` in `mock-store.ts`): bump it after editing the seed and the running dev server reseeds on the next request - no restart needed.
- **Resets on server restart** - data lives in process memory (`globalThis`); survives dev hot reload, not a restart. Not shared across serverless instances - demo locally / on a single Node server.
- Session = httpOnly cookie `wesley_demo_session` holding the auth user id. **Not secure** - demo only.
- Stale cookie (after restart, user created at runtime is gone) → "Access not set up yet" screen → Sign out → log in again.
- Forms library uploads are kept in memory; download returns a `data:` URL.
- No `ANTHROPIC_API_KEY` needed except for Roster → "Nhập từ ảnh".

## Code layout

| Path | Role |
|---|---|
| `src/lib/db/server.ts` | `createClient()` for RSC / server actions - mock client bound to request cookies |
| `src/lib/db/admin.ts` | `createAdminClient()` - same mock, no session |
| `src/lib/db/middleware.ts` | `updateSession()` - cookie-presence guard for `/portal*` + `/login` (+ redirects marketing routes into the portal while `MARKETING_SITE_ENABLED` is off); passes pathname header to the portal layout |
| `src/lib/db/current-user.ts` | `getCurrentUser()` / `canAccessPortal()` / role helpers |
| `src/lib/db/mock/mock-store.ts` | Tables + seed + demo login (from env) |
| `src/lib/db/mock/mock-seed-staff-roster.ts` | Staff, roles, shift templates, 1 week roster + on-call |
| `src/lib/db/mock/mock-seed-rooms-residents.ts` | 30 rooms + 30 residents |
| `src/lib/db/mock/mock-seed-stock.ts` | Providers, products (2 stores), levels, ledger, orders |
| `src/lib/db/mock/mock-query-builder.ts` | supabase-js-compatible query builder (`select/insert/update/upsert/delete`, `eq/neq/gt/gte/lt/lte/is/in/not/or/contains/match`, `order/limit/single/maybeSingle`) |
| `src/lib/db/mock/mock-select-projection.ts` | Select-string parsing + embeds (`staff(name)`, `stock_levels(qty_now)`) by FK naming |
| `src/lib/db/mock/mock-table-keys.ts` | PKs / unique keys (→ `23505`) / embed FK overrides |
| `src/lib/db/mock/mock-rpc-functions.ts` | Ports of `today_on_duty`, `today_on_call`, `approve_leave`, `rename_role`, `record_stock_movement`, `delete_stock_movement` |
| `src/lib/db/mock/mock-client.ts` | `from` / `rpc` / `auth` (incl. `auth.admin`) / `storage` |

The data (`src/lib/data/*`) and action (`src/lib/actions/*`) layers are **unchanged** - they call the same API. Hidden-screen enforcement moved from middleware to `src/app/portal/layout.tsx` (middleware runs in a separate bundle and can't read the in-memory store).

## Switching to AWS

Replace the bodies of `src/lib/db/server.ts`, `admin.ts`, `middleware.ts` (and auth in `actions/auth.ts`) with the AWS-backed client/auth; delete `src/lib/db/mock/`. Schema: run `db/init.sql` once on the empty AWS Postgres (`psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/init.sql`). `scripts/db/*` still target Supabase and are legacy until ported.
