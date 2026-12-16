-- Receive by the bag, issue by the piece. An item can say how many small units
-- one of its units holds (1 bag = 16 pcs). For those items stock_levels.qty_now
-- and stock_movements.qty / after_qty / dests[].qty count SMALL units; par,
-- price and order lines stay per pack. Items without a pack size are unchanged.
begin;
alter table public.products
  add column pack_size int check (pack_size > 1),
  add column small_unit text,
  add constraint products_pack_complete check ((pack_size is null) = (small_unit is null));

-- Small units per unit as entered: "2 bag" is qty 32, unit bag, unit_factor 16.
alter table public.stock_movements
  add column unit_factor int not null default 1 check (unit_factor > 0);

-- Same function plus p_unit_factor. Replaced rather than overloaded so calls
-- that don't send it still resolve.
drop function public.record_stock_movement(text, text, text, int, text, text, numeric, jsonb, text, text, uuid, date);
create function public.record_stock_movement(
  p_product_id text, p_building_id text, p_direction text, p_qty int,
  p_unit text, p_provider_id text, p_unit_price numeric, p_dests jsonb,
  p_receiver text, p_note text, p_actor_id uuid, p_move_date date,
  p_unit_factor int default 1
) returns public.stock_movements
language plpgsql set search_path = '' as $$
declare v_cur int; v_new int; v_row public.stock_movements;
begin
  if p_qty is null or p_qty <= 0 then raise exception 'qty must be positive'; end if;
  insert into public.stock_levels(product_id, building_id, qty_now)
    values (p_product_id, p_building_id, 0) on conflict do nothing;
  select qty_now into v_cur from public.stock_levels
    where product_id = p_product_id and building_id = p_building_id for update;
  if p_direction = 'out' and coalesce(v_cur,0) < p_qty then
    raise exception 'insufficient stock: have %, need %', coalesce(v_cur,0), p_qty;
  end if;
  v_new := greatest(0, coalesce(v_cur,0) + case when p_direction = 'in' then p_qty else -p_qty end);
  update public.stock_levels set qty_now = v_new, updated_at = now()
    where product_id = p_product_id and building_id = p_building_id;
  insert into public.stock_movements(building_id, product_id, direction, qty, after_qty,
      unit, unit_factor, provider_id, unit_price, dests, receiver, note, actor_id, move_date)
    values (p_building_id, p_product_id, p_direction, p_qty, v_new, p_unit, coalesce(p_unit_factor, 1),
      p_provider_id, p_unit_price, p_dests, p_receiver, p_note, p_actor_id, coalesce(p_move_date, current_date))
    returning * into v_row;
  return v_row;
end $$;

-- Set, change or remove an item's pack size, keeping balance and ledger in step.
--  set:    p_count_in_packs says what the numbers so far counted. Packs are
--          multiplied out (balance and history); pieces keep their numbers
--          and the ledger is relabelled with the small unit.
--  change: the pieces on the shelf don't change, so no number does.
--  remove: back to whole packs, only if nothing was ever counted in pieces.
create function public.set_product_pack(
  p_product_id text, p_unit text, p_pack_size int, p_small_unit text, p_count_in_packs boolean
) returns void
language plpgsql set search_path = '' as $$
declare v_old int;
begin
  select pack_size into v_old from public.products where id = p_product_id for update;
  if not found then raise exception 'item not found'; end if;
  perform 1 from public.stock_levels where product_id = p_product_id for update;

  if v_old is null and p_pack_size is not null then
    if p_count_in_packs is null then raise exception 'say what the current count is in'; end if;
    if p_count_in_packs then
      update public.stock_levels set qty_now = qty_now * p_pack_size, updated_at = now()
        where product_id = p_product_id;
      update public.stock_movements
        set qty = qty * p_pack_size, after_qty = after_qty * p_pack_size, unit_factor = unit_factor * p_pack_size,
            dests = case when jsonb_typeof(dests) = 'array' then (
              select coalesce(jsonb_agg(d || jsonb_build_object('qty', coalesce((d->>'qty')::int, 0) * p_pack_size) order by n), '[]'::jsonb)
              from jsonb_array_elements(dests) with ordinality as t(d, n)) else dests end
        where product_id = p_product_id;
    else
      update public.stock_movements set unit = p_small_unit where product_id = p_product_id;
    end if;
  elsif v_old is not null and p_pack_size is null then
    if exists (select 1 from public.stock_levels where product_id = p_product_id and qty_now % v_old <> 0)
      or exists (select 1 from public.stock_movements where product_id = p_product_id
                 and (unit_factor % v_old <> 0 or after_qty % v_old <> 0)) then
      raise exception 'This item has stock counted in small units, so its pack size can be changed but not removed.';
    end if;
    update public.stock_levels set qty_now = qty_now / v_old, updated_at = now()
      where product_id = p_product_id;
    update public.stock_movements
      set qty = qty / v_old, after_qty = after_qty / v_old, unit_factor = unit_factor / v_old,
          dests = case when jsonb_typeof(dests) = 'array' then (
            select coalesce(jsonb_agg(d || jsonb_build_object('qty', coalesce((d->>'qty')::int, 0) / v_old) order by n), '[]'::jsonb)
            from jsonb_array_elements(dests) with ordinality as t(d, n)) else dests end
      where product_id = p_product_id;
  end if;

  update public.products set unit = p_unit, pack_size = p_pack_size, small_unit = p_small_unit
    where id = p_product_id;
end $$;

revoke all on function public.record_stock_movement(text, text, text, int, text, text, numeric, jsonb, text, text, uuid, date, int) from public, anon;
revoke all on function public.set_product_pack(text, text, int, text, boolean) from public, anon;
grant execute on function public.record_stock_movement(text, text, text, int, text, text, numeric, jsonb, text, text, uuid, date, int) to authenticated, service_role;
grant execute on function public.set_product_pack(text, text, int, text, boolean) to authenticated, service_role;
commit;
notify pgrst, 'reload schema';
