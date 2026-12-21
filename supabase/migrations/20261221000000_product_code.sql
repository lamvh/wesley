-- The supplier's item number (USL "Item No." 10155, 1432A...), printed on
-- packing slips and invoices. Lets staff find an item by the code on the
-- paperwork. Optional; unique per home, ignoring case, when set.
begin;
alter table public.products add column code text check (code is null or (code = btrim(code) and code <> ''));
create unique index products_building_code_ci on public.products (building_id, lower(code)) where code is not null;
commit;
notify pgrst, 'reload schema';
