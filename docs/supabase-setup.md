# Supabase setup (2026-12-16)

The app runs on Supabase (Postgres + Auth + Storage) when its env is set, otherwise on the in-memory demo DB ([demo-mode-mock-database.md](demo-mode-mock-database.md)).

## Env

| Variable | Where to find it (Supabase dashboard) | Needed on |
|---|---|---|
| `SUPABASE_URL` | Project Settings → Data API | `.env.local` + host |
| `SUPABASE_PUBLISHABLE_KEY` | Project Settings → API Keys (or legacy anon key) | `.env.local` + host |
| `SUPABASE_SECRET_KEY` | Project Settings → API Keys (or legacy service_role key). Bypasses RLS | `.env.local` + host |
| `SUPABASE_DB_URL` | Connect → Session pooler, port 5432 (the direct host is IPv6-only) | `.env.local` only |

- All server-only and read at runtime: on Cloudflare set them as Worker **secrets**, not Build variables.
- First three all empty → demo mode. Only some set → requests fail with an error naming the missing ones (never a silent fallback to the demo login).
- The old names (`NEXT_PUBLIC_SUPABASE_*`, `DIRECT_URL`, `DATABASE_URL`) belong to the previous project and are no longer read by the app, `apply-migration.mts` or `create-super-admin-user.mts`. **Other `scripts/db/*` still read them**, so they act on the previous project; port before use.

## First run (new, empty project)

```bash
node scripts/db/apply-migration.mts supabase/migrations/20261216000000_init.sql
node scripts/db/apply-migration.mts supabase/migrations/20261216080000_product_details.sql
node scripts/db/apply-migration.mts supabase/migrations/20261216090000_stock_units.sql
node scripts/db/apply-migration.mts supabase/migrations/20261216100000_stock_pack_units.sql
node scripts/db/create-super-admin-user.mts   # uses ADMIN_USERNAME / ADMIN_PASSWORD (8+ chars)
```

Then in the dashboard turn off Authentication → Sign In / Providers → "Allow new users to sign up": accounts are created in Portal → Users. (A self-registered account has no `app_users` row, so it gets no data.)

The DB starts with roles, permissions, the 2 homes and empty site content. `supabase/seed/*` was written for the old schema and is not applied.

## Schema changes

Add a new `supabase/migrations/<YYYYMMDDHHMMSS>_<name>.sql` and run it with `apply-migration.mts`; don't edit the init file once applied. New tables need RLS enabled, the same `full_access` policy **and** explicit grants.

## Access

Only 1-2 trusted people use the portal, so there are no per-role rules in the database: **any account (in `app_users`, not removed, not Suspended) can read and write everything.** Without an account: only site content and the `/today` board.

- RLS stays on with that single rule (`has_account()`); turning it off would open the data to anyone holding the publishable key.
- The app still limits a few screens (Users, Settings, Forms, Website) to admins, so give everyone the **Super Admin** role. The Roles & permissions matrix has no effect on data.

## Code

`src/lib/db/`: `supabase-config.ts` (env), `server.ts` (session client, RLS applies), `admin.ts` (secret key), `middleware.ts` (session refresh + guards). Session cookies are httpOnly; there is no browser client.
