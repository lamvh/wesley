-- The list of units a stock item can be counted in (box, bag, bottle...),
-- managed from Stock & supplies. products.unit keeps the name itself, so
-- existing rows and ledger entries stay readable as they are.
begin;
create table public.stock_units (
  name       text primary key check (name = btrim(name) and name <> ''),
  created_at timestamptz not null default now()
);
-- "Box" and "box" are the same unit.
create unique index stock_units_name_ci on public.stock_units (lower(name));

insert into public.stock_units (name)
  select distinct on (lower(btrim(unit))) btrim(unit) from public.products where btrim(unit) <> ''
  on conflict do nothing;
insert into public.stock_units (name)
  values ('box'), ('bag'), ('bottle'), ('pcs'), ('pack'), ('roll'), ('carton'), ('tube')
  on conflict do nothing;

alter table public.stock_units enable row level security;
create policy full_access on public.stock_units for all to authenticated
  using ((select public.has_account())) with check ((select public.has_account()));
revoke all on public.stock_units from anon;
grant select, insert, update, delete on public.stock_units to authenticated, service_role;
commit;
notify pgrst, 'reload schema';
