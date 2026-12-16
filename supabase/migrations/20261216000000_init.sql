-- ═══════════════════════════════════════════════════════════════════════════
-- Wesley Home & Care - database init for a NEW, EMPTY Supabase project.
--
-- Run once:  node scripts/db/apply-migration.mts supabase/migrations/20261216000000_init.sql
-- (or paste into Supabase Studio -> SQL Editor). It is one transaction: if any
-- statement fails, nothing is applied.
--
-- Access model: the app talks to Supabase only from the server, with the
-- signed-in person's session. Anyone with an account has full access; see the
-- Security section at the bottom.
--
-- Seeds only reference data the app needs: roles, the permission matrix, the
-- two homes and the empty website-content row. Create the first login with
-- scripts/db/create-super-admin-user.mts; everything else in the app.
-- ═══════════════════════════════════════════════════════════════════════════

begin;

create extension if not exists citext with schema extensions;

-- ── Access: roles, permissions, buildings, accounts ─────────────────────────

create table public.roles (
  id          text primary key,            -- super_admin|admin|nurse|carer|activities|family|stock_manager
  label       text not null,
  description text,
  is_system   boolean not null default false
);

create table public.role_permissions (
  role_id text not null references public.roles(id) on delete cascade,
  module  text not null,                   -- dashboard|residents|rooms|roster|meals|activities|family|stock|incidents|users|…
  action  text not null,                   -- view|create|edit|delete
  granted boolean not null default false,
  primary key (role_id, module, action)
);

create table public.buildings (
  id           text primary key,           -- wesley|lodge
  name         text not null,
  full_name    text,
  suburb       text,
  manager_name text,
  color        text,
  tint         text,
  created_at   timestamptz not null default now()
);

-- Login is by username (required) or email (optional). auth_id links the row
-- to its Supabase Auth account, which holds the password.
create table public.app_users (
  id             uuid primary key default gen_random_uuid(),
  auth_id        uuid unique references auth.users(id) on delete set null,
  username       extensions.citext unique not null,
  name           text not null,
  email          extensions.citext unique,
  role_id        text not null references public.roles(id),
  building_id    text references public.buildings(id),
  scope          text,
  status         text not null default 'Invited'
                 check (status in ('Active', 'Invited', 'Suspended')),
  last_active_at timestamptz,
  deleted_at     timestamptz,              -- soft delete; login blocked when set
  created_at     timestamptz not null default now()
);
create index app_users_active_idx on public.app_users (created_at desc) where deleted_at is null;

-- ── Residents & rooms ───────────────────────────────────────────────────────

create table public.rooms (
  building_id text not null references public.buildings(id),
  num         text not null,
  status      text not null default 'Available',  -- Occupied|Available|Maintenance|Respite
  tier        text,                               -- Normal|Premium|VIP
  note        text,
  sort_order  int not null default 0,
  primary key (building_id, num)
);

create table public.residents (
  id             uuid primary key default gen_random_uuid(),
  building_id    text references public.buildings(id),
  slug           text not null,
  name           text not null,
  pref           text,
  room           text,                     -- rooms.num within the same building
  age            int,
  dob            date,
  admitted_on    date,
  nhi            text,
  gender         text,
  resident_group text,
  phone          text,
  diet           text,
  mobility       text,
  gp             text,
  avatar         text,                     -- initials
  color          text,
  note           text,
  flags          text[] not null default '{}',
  created_at     timestamptz not null default now(),
  unique (building_id, slug)
);
create unique index residents_nhi_unique
  on public.residents (building_id, upper(nhi)) where nhi is not null and nhi <> '';

-- ── Staff, roles & roster ───────────────────────────────────────────────────

-- Roster bands (Nurse, HCA, …), ordered top-to-bottom by sort_order.
create table public.role_groups (
  id          text not null,
  building_id text not null references public.buildings(id),
  label       text not null,
  color       text not null default '#2C3563',
  tint        text not null default '#E4E6F2',
  sort_order  int  not null default 0,
  primary key (building_id, id)
);

-- Role registry; staff.role / staff.roles / shift_templates.role hold these
-- names (denormalised - rename via rename_role()).
create table public.staff_roles (
  building_id text not null references public.buildings(id),
  name        text not null,
  color       text not null default '#5B5347',
  tint        text not null default '#EFE7D7',
  group_id    text,                         -- null = unassigned band
  sort_order  int  not null default 0,
  hourly_rate numeric(6,2) not null default 0,
  primary key (building_id, name),
  foreign key (building_id, group_id) references public.role_groups (building_id, id) on delete set null
);
create index staff_roles_group_idx on public.staff_roles (building_id, group_id);

create table public.staff (
  id              uuid primary key default gen_random_uuid(),
  building_id     text references public.buildings(id),
  user_id         uuid references public.app_users(id) on delete set null,
  name            text not null,
  preferred_name  text,                    -- shown on roster / duty sheet / today board
  role            text not null,           -- primary role (staff_roles.name)
  roles           text[],                  -- all roles held
  roster_group_id text,
  initials        text,
  color           text,
  status          text not null default 'Active',  -- Active|Inactive|Suspended ("On leave" is derived)
  contract        text,
  hours           int,
  phone           text,
  start_label     text,
  annual          int not null default 0,  -- annual leave entitlement (days)
  taken           int not null default 0,  -- annual leave taken
  sick            int not null default 0,  -- sick leave entitlement
  sick_taken      int not null default 0,
  visa_type       text,
  visa_expiry     date,
  created_at      timestamptz not null default now(),
  constraint staff_roster_group_fk foreign key (building_id, roster_group_id)
    references public.role_groups (building_id, id) on delete set null
);

create table public.shift_templates (
  id          text primary key,
  building_id text references public.buildings(id),
  name        text not null,
  time_label  text,
  req         int not null default 1,      -- headcount required per day
  filled      int not null default 0,
  role        text,
  paid_hours  numeric(5,2),
  color       text,
  tint        text,
  border      text,
  created_at  timestamptz not null default now()
);

create table public.leave_requests (
  id          uuid primary key default gen_random_uuid(),
  building_id text references public.buildings(id),
  staff_id    uuid references public.staff(id) on delete cascade,
  type        text not null,                    -- Annual leave | Sick leave | Shift swap
  from_date   date,
  to_date     date,
  days        int not null default 1,
  status      text not null default 'Pending',  -- Pending | Approved | Declined
  note        text,
  created_at  timestamptz not null default now()
);

create table public.roster_shifts (
  id          uuid primary key default gen_random_uuid(),
  building_id text references public.buildings(id),
  staff_id    uuid not null references public.staff(id) on delete cascade,
  shift_date  date not null,
  shift_id    text not null,                -- shift_templates.id
  note        text,
  created_at  timestamptz not null default now(),
  unique (staff_id, shift_date, shift_id)
);
create index roster_shifts_week_idx on public.roster_shifts (building_id, shift_date);

create table public.roster_on_call (
  id           uuid primary key default gen_random_uuid(),
  building_id  text references public.buildings(id),
  on_call_date date not null,
  staff_id     uuid not null references public.staff(id) on delete cascade,
  created_at   timestamptz not null default now(),
  unique (building_id, on_call_date)
);
create index roster_on_call_week_idx on public.roster_on_call (building_id, on_call_date);

-- ── Stock & procurement (two stores: medical | general) ─────────────────────

create table public.providers (
  id            text primary key,
  building_id   text references public.buildings(id),
  name          text not null,
  category      text not null,
  contact_email text,
  phone         text,
  lead_time     text,
  terms         text,
  preferred     boolean not null default false,
  color         text,
  tint          text,
  created_at    timestamptz not null default now()
);

create table public.products (
  id          text primary key,
  building_id text references public.buildings(id),
  name        text not null,
  store       text not null default 'general' check (store in ('general', 'medical')),
  category    text not null,
  unit        text,
  price       numeric(10,2) not null default 0,
  provider_id text references public.providers(id) on delete set null,
  par         int not null default 0,
  created_at  timestamptz not null default now()
);
create index products_building_store_idx on public.products (building_id, store);

create table public.stock_levels (
  product_id  text references public.products(id) on delete cascade,
  building_id text references public.buildings(id),
  qty_now     int not null default 0,
  updated_at  timestamptz not null default now(),
  primary key (product_id, building_id)
);

create table public.stock_movements (
  id          uuid primary key default gen_random_uuid(),
  building_id text references public.buildings(id),
  product_id  text references public.products(id) on delete cascade,
  direction   text not null,                -- in | out
  qty         int not null,
  after_qty   int not null,                 -- on-hand after this move
  unit        text,
  provider_id text references public.providers(id) on delete set null,
  unit_price  numeric(10,2),
  dests       jsonb,                        -- out: [{room, person, home?, qty}]
  receiver    text,
  note        text,
  actor_id    uuid references public.app_users(id),
  moved_at    timestamptz not null default now(),
  move_date   date not null default current_date
);
create index stock_movements_product_idx on public.stock_movements (product_id, moved_at desc);

create table public.orders (
  id             uuid primary key default gen_random_uuid(),
  building_id    text references public.buildings(id),
  provider_id    text references public.providers(id) on delete set null,
  status         text not null default 'draft',  -- draft | placed
  placed_by      uuid references public.app_users(id),
  placed_at      timestamptz,
  total_excl_gst numeric(12,2),
  created_at     timestamptz not null default now()
);

create table public.order_lines (
  order_id   uuid references public.orders(id) on delete cascade,
  product_id text references public.products(id) on delete cascade,
  qty        int not null,
  unit_price numeric(10,2) not null,
  primary key (order_id, product_id)
);

-- ── Content & settings ──────────────────────────────────────────────────────

create table public.site_content (
  id         text primary key default 'site',
  content    jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Portal screens an admin switched off (deny-list keyed on nav href).
create table public.screen_visibility (
  href       text primary key,
  hidden     boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.app_users(id)
);

create table public.form_templates (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  category     text not null check (category in (
                 'Admission & discharge','Care plan','Clinical & assessment',
                 'Consent','Incident & risk','Medication','HR & staff',
                 'Policy & procedure','Other')),
  description  text,
  file_path    text not null,               -- object key in storage bucket "form-templates"
  file_name    text not null,
  mime_type    text,
  size_bytes   bigint,
  uploaded_by  uuid references public.app_users(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- ── Functions (atomic multi-table writes + public today board) ──────────────

-- Adjust on-hand + append the ledger row in one transaction.
create or replace function public.record_stock_movement(
  p_product_id text, p_building_id text, p_direction text, p_qty int,
  p_unit text, p_provider_id text, p_unit_price numeric, p_dests jsonb,
  p_receiver text, p_note text, p_actor_id uuid, p_move_date date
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
      unit, provider_id, unit_price, dests, receiver, note, actor_id, move_date)
    values (p_building_id, p_product_id, p_direction, p_qty, v_new, p_unit,
      p_provider_id, p_unit_price, p_dests, p_receiver, p_note, p_actor_id, coalesce(p_move_date, current_date))
    returning * into v_row;
  return v_row;
end $$;

-- Reverse the balance + remove the ledger row.
create or replace function public.delete_stock_movement(p_id uuid)
returns void language plpgsql set search_path = '' as $$
declare v public.stock_movements;
begin
  select * into v from public.stock_movements where id = p_id;
  if not found then return; end if;
  update public.stock_levels
    set qty_now = greatest(0, qty_now + case when v.direction = 'in' then -v.qty else v.qty end),
        updated_at = now()
    where product_id = v.product_id and building_id = v.building_id;
  delete from public.stock_movements where id = p_id;
end $$;

-- Approve once; debit the matching balance (annual vs sick). Idempotent.
create or replace function public.approve_leave(p_id uuid)
returns void language plpgsql set search_path = '' as $$
declare v public.leave_requests;
begin
  select * into v from public.leave_requests where id = p_id for update;
  if not found or v.status = 'Approved' then return; end if;
  update public.leave_requests set status = 'Approved' where id = p_id;
  if v.type = 'Annual leave' then
    update public.staff set taken = coalesce(taken,0) + coalesce(v.days,0) where id = v.staff_id;
  elsif v.type = 'Sick leave' then
    update public.staff set sick_taken = coalesce(sick_taken,0) + coalesce(v.days,0) where id = v.staff_id;
  end if;
end $$;

-- Rename a role and every denormalised reference in one transaction.
create or replace function public.rename_role(p_building text, p_old text, p_new text)
returns void language plpgsql set search_path = '' as $$
begin
  p_new := btrim(p_new);
  if p_new = '' or p_old = '' then raise exception 'Role name is required'; end if;
  if p_old = p_new then return; end if;
  if not exists (select 1 from public.staff_roles where building_id = p_building and name = p_old) then
    raise exception 'Role "%" no longer exists', p_old;
  end if;
  if exists (select 1 from public.staff_roles where building_id = p_building and name = p_new) then
    raise exception 'Role "%" already exists', p_new;
  end if;
  update public.staff_roles set name = p_new where building_id = p_building and name = p_old;
  update public.staff set role = p_new where building_id = p_building and role = p_old;
  update public.staff set roles = array_replace(roles, p_old, p_new)
    where building_id = p_building and p_old = any(roles);
  update public.shift_templates set role = p_new where building_id = p_building and role = p_old;
end $$;

-- Public /today board: today's (Auckland) on-duty rows, preferred name first.
-- SECURITY DEFINER: the board is anonymous and has no access to the tables; this
-- exposes only name, role, shift time and building for today.
create or replace function public.today_on_duty()
returns table (building_id text, role text, staff_name text, shift_time text)
language sql stable security definer set search_path = '' as $$
  select coalesce(st.building_id, rs.building_id) as building_id,
         coalesce(nullif(st.role, ''), s.role) as role,
         coalesce(nullif(s.preferred_name, ''), s.name) as staff_name,
         coalesce(st.time_label, st.name) as shift_time
  from public.roster_shifts rs
  join public.staff s on s.id = rs.staff_id
  left join public.shift_templates st on st.id = rs.shift_id
  where rs.shift_date = (now() at time zone 'Pacific/Auckland')::date
  order by 1, 2, 4;
$$;

-- Public /today board: today's (Auckland) on-call person per building.
create or replace function public.today_on_call()
returns table (building_id text, staff_name text)
language sql stable security definer set search_path = '' as $$
  select oc.building_id, coalesce(nullif(s.preferred_name, ''), s.name) as staff_name
  from public.roster_on_call oc
  join public.staff s on s.id = oc.staff_id
  where oc.on_call_date = (now() at time zone 'Pacific/Auckland')::date;
$$;

-- ── Security ────────────────────────────────────────────────────────────────
-- One rule: a signed-in person with an app account has full access to
-- everything. No per-role restrictions. Everyone else gets nothing, except the
-- public website copy and the /today board.

-- True when the caller has an account that isn't removed or suspended. Checked
-- instead of just "signed in" so a self-registered login gets no data.
-- SECURITY DEFINER so the policy on app_users can call it without recursing.
create or replace function public.has_account()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.app_users u
    where u.auth_id = (select auth.uid()) and u.deleted_at is null and u.status <> 'Suspended'
  );
$$;

do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy full_access on public.%I for all to authenticated
      using ((select public.has_account())) with check ((select public.has_account()))', t);
  end loop;
end $$;

create policy public_read on public.site_content for select to anon using (true);

-- Privileges are explicit instead of relying on project defaults.
revoke all on all tables in schema public from anon;
grant select on public.site_content to anon;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
grant execute on function public.today_on_duty(), public.today_on_call() to anon;

-- Private bucket for the forms library.
insert into storage.buckets (id, name, public, file_size_limit)
  values ('form-templates', 'form-templates', false, 10485760);
create policy form_templates_files on storage.objects for all to authenticated
  using (bucket_id = 'form-templates' and (select public.has_account()))
  with check (bucket_id = 'form-templates' and (select public.has_account()));

-- ── Reference data ──────────────────────────────────────────────────────────

insert into public.roles (id, label, description, is_system) values
  ('super_admin',   'Super Admin',      'Full system access',             true),
  ('admin',         'Administrator',    'Facility management',            false),
  ('nurse',         'Registered Nurse', 'Clinical care',                  false),
  ('carer',         'Carer',            'Daily resident care',            false),
  ('activities',    'Activities',       'Activities & wellbeing',         false),
  ('family',        'Family',           'Whānau portal access',           false),
  ('stock_manager', 'Stock Manager',    'Stock & supplies ordering only', false);

insert into public.role_permissions (role_id, module, action, granted) values
  ('super_admin','dashboard','view',true),
  ('super_admin','dashboard','create',true),
  ('super_admin','dashboard','edit',true),
  ('super_admin','dashboard','delete',true),
  ('super_admin','residents','view',true),
  ('super_admin','residents','create',true),
  ('super_admin','residents','edit',true),
  ('super_admin','residents','delete',true),
  ('super_admin','rooms','view',true),
  ('super_admin','rooms','create',true),
  ('super_admin','rooms','edit',true),
  ('super_admin','rooms','delete',true),
  ('super_admin','roster','view',true),
  ('super_admin','roster','create',true),
  ('super_admin','roster','edit',true),
  ('super_admin','roster','delete',true),
  ('super_admin','meals','view',true),
  ('super_admin','meals','create',true),
  ('super_admin','meals','edit',true),
  ('super_admin','meals','delete',true),
  ('super_admin','activities','view',true),
  ('super_admin','activities','create',true),
  ('super_admin','activities','edit',true),
  ('super_admin','activities','delete',true),
  ('super_admin','family','view',true),
  ('super_admin','family','create',true),
  ('super_admin','family','edit',true),
  ('super_admin','family','delete',true),
  ('super_admin','stock','view',true),
  ('super_admin','stock','create',true),
  ('super_admin','stock','edit',true),
  ('super_admin','stock','delete',true),
  ('super_admin','forms','view',true),
  ('super_admin','forms','create',true),
  ('super_admin','forms','edit',true),
  ('super_admin','forms','delete',true),
  ('super_admin','incidents','view',true),
  ('super_admin','incidents','create',true),
  ('super_admin','incidents','edit',true),
  ('super_admin','incidents','delete',true),
  ('super_admin','users','view',true),
  ('super_admin','users','create',true),
  ('super_admin','users','edit',true),
  ('super_admin','users','delete',true),
  ('admin','dashboard','view',true),
  ('admin','dashboard','create',true),
  ('admin','dashboard','edit',true),
  ('admin','dashboard','delete',false),
  ('admin','residents','view',true),
  ('admin','residents','create',true),
  ('admin','residents','edit',true),
  ('admin','residents','delete',true),
  ('admin','rooms','view',true),
  ('admin','rooms','create',true),
  ('admin','rooms','edit',true),
  ('admin','rooms','delete',true),
  ('admin','roster','view',true),
  ('admin','roster','create',true),
  ('admin','roster','edit',true),
  ('admin','roster','delete',true),
  ('admin','meals','view',true),
  ('admin','meals','create',true),
  ('admin','meals','edit',true),
  ('admin','meals','delete',true),
  ('admin','activities','view',true),
  ('admin','activities','create',true),
  ('admin','activities','edit',true),
  ('admin','activities','delete',true),
  ('admin','family','view',true),
  ('admin','family','create',true),
  ('admin','family','edit',true),
  ('admin','family','delete',true),
  ('admin','stock','view',true),
  ('admin','stock','create',true),
  ('admin','stock','edit',true),
  ('admin','stock','delete',true),
  ('admin','forms','view',true),
  ('admin','forms','create',true),
  ('admin','forms','edit',true),
  ('admin','forms','delete',true),
  ('admin','incidents','view',true),
  ('admin','incidents','create',true),
  ('admin','incidents','edit',true),
  ('admin','incidents','delete',true),
  ('admin','users','view',true),
  ('admin','users','create',true),
  ('admin','users','edit',true),
  ('admin','users','delete',true),
  ('nurse','dashboard','view',true),
  ('nurse','dashboard','create',false),
  ('nurse','dashboard','edit',false),
  ('nurse','dashboard','delete',false),
  ('nurse','residents','view',true),
  ('nurse','residents','create',true),
  ('nurse','residents','edit',true),
  ('nurse','residents','delete',false),
  ('nurse','rooms','view',true),
  ('nurse','rooms','create',false),
  ('nurse','rooms','edit',false),
  ('nurse','rooms','delete',false),
  ('nurse','roster','view',true),
  ('nurse','roster','create',false),
  ('nurse','roster','edit',false),
  ('nurse','roster','delete',false),
  ('nurse','meals','view',true),
  ('nurse','meals','create',false),
  ('nurse','meals','edit',true),
  ('nurse','meals','delete',false),
  ('nurse','activities','view',true),
  ('nurse','activities','create',false),
  ('nurse','activities','edit',false),
  ('nurse','activities','delete',false),
  ('nurse','family','view',true),
  ('nurse','family','create',true),
  ('nurse','family','edit',false),
  ('nurse','family','delete',false),
  ('nurse','stock','view',true),
  ('nurse','stock','create',false),
  ('nurse','stock','edit',false),
  ('nurse','stock','delete',false),
  ('nurse','forms','view',false),
  ('nurse','forms','create',false),
  ('nurse','forms','edit',false),
  ('nurse','forms','delete',false),
  ('nurse','incidents','view',true),
  ('nurse','incidents','create',true),
  ('nurse','incidents','edit',true),
  ('nurse','incidents','delete',false),
  ('nurse','users','view',false),
  ('nurse','users','create',false),
  ('nurse','users','edit',false),
  ('nurse','users','delete',false),
  ('carer','dashboard','view',true),
  ('carer','dashboard','create',false),
  ('carer','dashboard','edit',false),
  ('carer','dashboard','delete',false),
  ('carer','residents','view',true),
  ('carer','residents','create',false),
  ('carer','residents','edit',true),
  ('carer','residents','delete',false),
  ('carer','rooms','view',true),
  ('carer','rooms','create',false),
  ('carer','rooms','edit',false),
  ('carer','rooms','delete',false),
  ('carer','roster','view',true),
  ('carer','roster','create',false),
  ('carer','roster','edit',false),
  ('carer','roster','delete',false),
  ('carer','meals','view',true),
  ('carer','meals','create',false),
  ('carer','meals','edit',false),
  ('carer','meals','delete',false),
  ('carer','activities','view',true),
  ('carer','activities','create',false),
  ('carer','activities','edit',false),
  ('carer','activities','delete',false),
  ('carer','family','view',true),
  ('carer','family','create',false),
  ('carer','family','edit',false),
  ('carer','family','delete',false),
  ('carer','stock','view',false),
  ('carer','stock','create',false),
  ('carer','stock','edit',false),
  ('carer','stock','delete',false),
  ('carer','forms','view',false),
  ('carer','forms','create',false),
  ('carer','forms','edit',false),
  ('carer','forms','delete',false),
  ('carer','incidents','view',true),
  ('carer','incidents','create',true),
  ('carer','incidents','edit',false),
  ('carer','incidents','delete',false),
  ('carer','users','view',false),
  ('carer','users','create',false),
  ('carer','users','edit',false),
  ('carer','users','delete',false),
  ('activities','dashboard','view',true),
  ('activities','dashboard','create',false),
  ('activities','dashboard','edit',false),
  ('activities','dashboard','delete',false),
  ('activities','residents','view',true),
  ('activities','residents','create',false),
  ('activities','residents','edit',false),
  ('activities','residents','delete',false),
  ('activities','rooms','view',false),
  ('activities','rooms','create',false),
  ('activities','rooms','edit',false),
  ('activities','rooms','delete',false),
  ('activities','roster','view',true),
  ('activities','roster','create',false),
  ('activities','roster','edit',false),
  ('activities','roster','delete',false),
  ('activities','meals','view',true),
  ('activities','meals','create',false),
  ('activities','meals','edit',false),
  ('activities','meals','delete',false),
  ('activities','activities','view',true),
  ('activities','activities','create',true),
  ('activities','activities','edit',true),
  ('activities','activities','delete',true),
  ('activities','family','view',true),
  ('activities','family','create',true),
  ('activities','family','edit',false),
  ('activities','family','delete',false),
  ('activities','stock','view',true),
  ('activities','stock','create',false),
  ('activities','stock','edit',false),
  ('activities','stock','delete',false),
  ('activities','forms','view',false),
  ('activities','forms','create',false),
  ('activities','forms','edit',false),
  ('activities','forms','delete',false),
  ('activities','incidents','view',true),
  ('activities','incidents','create',false),
  ('activities','incidents','edit',false),
  ('activities','incidents','delete',false),
  ('activities','users','view',false),
  ('activities','users','create',false),
  ('activities','users','edit',false),
  ('activities','users','delete',false),
  ('family','dashboard','view',false),
  ('family','dashboard','create',false),
  ('family','dashboard','edit',false),
  ('family','dashboard','delete',false),
  ('family','residents','view',true),
  ('family','residents','create',false),
  ('family','residents','edit',false),
  ('family','residents','delete',false),
  ('family','rooms','view',false),
  ('family','rooms','create',false),
  ('family','rooms','edit',false),
  ('family','rooms','delete',false),
  ('family','roster','view',false),
  ('family','roster','create',false),
  ('family','roster','edit',false),
  ('family','roster','delete',false),
  ('family','meals','view',true),
  ('family','meals','create',false),
  ('family','meals','edit',false),
  ('family','meals','delete',false),
  ('family','activities','view',true),
  ('family','activities','create',false),
  ('family','activities','edit',false),
  ('family','activities','delete',false),
  ('family','family','view',true),
  ('family','family','create',true),
  ('family','family','edit',false),
  ('family','family','delete',false),
  ('family','stock','view',false),
  ('family','stock','create',false),
  ('family','stock','edit',false),
  ('family','stock','delete',false),
  ('family','forms','view',false),
  ('family','forms','create',false),
  ('family','forms','edit',false),
  ('family','forms','delete',false),
  ('family','incidents','view',false),
  ('family','incidents','create',false),
  ('family','incidents','edit',false),
  ('family','incidents','delete',false),
  ('family','users','view',false),
  ('family','users','create',false),
  ('family','users','edit',false),
  ('family','users','delete',false),
  ('stock_manager','dashboard','view',true),
  ('stock_manager','dashboard','create',false),
  ('stock_manager','dashboard','edit',false),
  ('stock_manager','dashboard','delete',false),
  ('stock_manager','residents','view',false),
  ('stock_manager','residents','create',false),
  ('stock_manager','residents','edit',false),
  ('stock_manager','residents','delete',false),
  ('stock_manager','rooms','view',false),
  ('stock_manager','rooms','create',false),
  ('stock_manager','rooms','edit',false),
  ('stock_manager','rooms','delete',false),
  ('stock_manager','roster','view',false),
  ('stock_manager','roster','create',false),
  ('stock_manager','roster','edit',false),
  ('stock_manager','roster','delete',false),
  ('stock_manager','meals','view',false),
  ('stock_manager','meals','create',false),
  ('stock_manager','meals','edit',false),
  ('stock_manager','meals','delete',false),
  ('stock_manager','activities','view',false),
  ('stock_manager','activities','create',false),
  ('stock_manager','activities','edit',false),
  ('stock_manager','activities','delete',false),
  ('stock_manager','family','view',false),
  ('stock_manager','family','create',false),
  ('stock_manager','family','edit',false),
  ('stock_manager','family','delete',false),
  ('stock_manager','stock','view',true),
  ('stock_manager','stock','create',true),
  ('stock_manager','stock','edit',true),
  ('stock_manager','stock','delete',true),
  ('stock_manager','forms','view',false),
  ('stock_manager','forms','create',false),
  ('stock_manager','forms','edit',false),
  ('stock_manager','forms','delete',false),
  ('stock_manager','incidents','view',false),
  ('stock_manager','incidents','create',false),
  ('stock_manager','incidents','edit',false),
  ('stock_manager','incidents','delete',false),
  ('stock_manager','users','view',false),
  ('stock_manager','users','create',false),
  ('stock_manager','users','edit',false),
  ('stock_manager','users','delete',false);

insert into public.buildings (id, name, full_name, suburb, color, tint) values
  ('wesley', 'Wesley',    'Victoria at Mt Eden', 'Mt Eden, Auckland', '#2C3563', '#E4E6F2'),
  ('lodge',  'The Lodge', 'The Lodge at Epsom',  'Epsom, Auckland',   '#3d6b74', '#DEEAEC');

insert into public.site_content (id, content) values ('site', '{}'::jsonb);

commit;
