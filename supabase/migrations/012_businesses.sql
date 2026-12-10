-- Multi-negocio: businesses, business_id, DEMO, login por código.
-- Pegá este archivo en Supabase → SQL Editor → Run (después de 011).

-- =============================================================================
-- Schema
-- =============================================================================

create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  name text not null,
  created_at timestamptz not null default now(),
  constraint businesses_code_unique unique (code),
  constraint businesses_code_format check (code ~ '^[A-Z0-9]{3,16}$'),
  constraint businesses_name_not_blank check (length(trim(name)) > 0)
);

create index if not exists businesses_code_idx on public.businesses (code);

insert into public.businesses (code, name)
values ('DEMO', 'Demo')
on conflict (code) do nothing;

do $$
declare
  v_demo uuid;
begin
  select id into v_demo from public.businesses where code = 'DEMO';

  -- staff
  alter table public.staff add column if not exists business_id uuid;
  update public.staff set business_id = v_demo where business_id is null;
  alter table public.staff alter column business_id set not null;
  if not exists (
    select 1 from pg_constraint where conname = 'staff_business_id_fkey'
  ) then
    alter table public.staff
      add constraint staff_business_id_fkey
      foreign key (business_id) references public.businesses (id);
  end if;

  -- products
  alter table public.products add column if not exists business_id uuid;
  update public.products set business_id = v_demo where business_id is null;
  alter table public.products alter column business_id set not null;
  if not exists (
    select 1 from pg_constraint where conname = 'products_business_id_fkey'
  ) then
    alter table public.products
      add constraint products_business_id_fkey
      foreign key (business_id) references public.businesses (id);
  end if;

  -- sales
  alter table public.sales add column if not exists business_id uuid;
  update public.sales set business_id = v_demo where business_id is null;
  alter table public.sales alter column business_id set not null;
  if not exists (
    select 1 from pg_constraint where conname = 'sales_business_id_fkey'
  ) then
    alter table public.sales
      add constraint sales_business_id_fkey
      foreign key (business_id) references public.businesses (id);
  end if;

  -- cash_shifts
  if to_regclass('public.cash_shifts') is not null then
    alter table public.cash_shifts add column if not exists business_id uuid;
    update public.cash_shifts set business_id = v_demo where business_id is null;
    alter table public.cash_shifts alter column business_id set not null;
    if not exists (
      select 1 from pg_constraint where conname = 'cash_shifts_business_id_fkey'
    ) then
      alter table public.cash_shifts
        add constraint cash_shifts_business_id_fkey
        foreign key (business_id) references public.businesses (id);
    end if;
  end if;

  -- stock_movements
  if to_regclass('public.stock_movements') is not null then
    alter table public.stock_movements add column if not exists business_id uuid;
    update public.stock_movements set business_id = v_demo where business_id is null;
    alter table public.stock_movements alter column business_id set not null;
    if not exists (
      select 1 from pg_constraint where conname = 'stock_movements_business_id_fkey'
    ) then
      alter table public.stock_movements
        add constraint stock_movements_business_id_fkey
        foreign key (business_id) references public.businesses (id);
    end if;
  end if;

  -- pos_settings: de id='main' a PK business_id
  alter table public.pos_settings add column if not exists business_id uuid;
  update public.pos_settings set business_id = v_demo where id = 'main' and business_id is null;
  update public.pos_settings set business_id = v_demo where business_id is null;

  if not exists (select 1 from public.pos_settings where business_id = v_demo) then
    insert into public.pos_settings (id, business_id, data)
    values (
      v_demo::text,
      v_demo,
      jsonb_build_object(
        'businessName', 'Demo',
        'tagline', 'Punto de venta',
        'lowStockThreshold', 5,
        'receiptFooter', 'Comprobante interno, no fiscal',
        'enabledPayments', jsonb_build_array('efectivo', 'debito', 'credito', 'transferencia'),
        'showScanHints', true,
        'cashShiftsEnabled', true,
        'discountsEnabled', true,
        'maxDiscountPercent', 50,
        'requirePinAbovePercent', 10
      )
    );
  end if;

  alter table public.pos_settings alter column business_id set not null;

  if not exists (
    select 1 from pg_constraint where conname = 'pos_settings_business_id_fkey'
  ) then
    alter table public.pos_settings
      add constraint pos_settings_business_id_fkey
      foreign key (business_id) references public.businesses (id);
  end if;
end $$;

-- Drop old uniques / checks and recreate scoped
alter table public.staff drop constraint if exists staff_name_unique;
alter table public.products drop constraint if exists products_barcode_unique;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'staff_business_name_unique'
  ) then
    alter table public.staff
      add constraint staff_business_name_unique unique (business_id, name);
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'products_business_barcode_unique'
  ) then
    alter table public.products
      add constraint products_business_barcode_unique unique (business_id, barcode);
  end if;
end $$;

drop index if exists public.cash_shifts_one_open_idx;
create unique index if not exists cash_shifts_one_open_per_business_idx
  on public.cash_shifts (business_id)
  where status = 'open';

drop index if exists public.sales_client_id_unique;
create unique index if not exists sales_business_client_id_unique
  on public.sales (business_id, client_id)
  where client_id is not null;

-- pos_settings: cambiar PK a business_id
do $$
begin
  -- quitar check id = 'main' si existe
  if exists (
    select 1 from pg_constraint
    where conrelid = 'public.pos_settings'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%main%'
  ) then
    execute (
      select 'alter table public.pos_settings drop constraint ' || quote_ident(conname)
      from pg_constraint
      where conrelid = 'public.pos_settings'::regclass
        and contype = 'c'
        and pg_get_constraintdef(oid) ilike '%main%'
      limit 1
    );
  end if;

  alter table public.pos_settings drop constraint if exists pos_settings_pkey;
  alter table public.pos_settings drop column if exists id;
  if not exists (
    select 1 from pg_constraint where conname = 'pos_settings_pkey'
  ) then
    alter table public.pos_settings add primary key (business_id);
  end if;
end $$;

create index if not exists staff_business_id_idx on public.staff (business_id);
create index if not exists products_business_id_idx on public.products (business_id);
create index if not exists sales_business_id_idx on public.sales (business_id);
create index if not exists cash_shifts_business_id_idx on public.cash_shifts (business_id);
create index if not exists stock_movements_business_id_idx on public.stock_movements (business_id);


-- =============================================================================
-- Helpers
-- =============================================================================

create or replace function public.normalize_business_code(p_code text)
returns text
language sql
immutable
as $$
  select upper(regexp_replace(coalesce(trim(p_code), ''), '[^A-Za-z0-9]', '', 'g'));
$$;

create or replace function public.current_business_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select s.business_id
  from public.staff_sessions sess
  join public.staff s on s.id = sess.staff_id
  where sess.token = public.staff_session_token()
    and sess.expires_at > now()
    and s.active
  limit 1;
$$;

create or replace function public.require_business()
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  v_id := public.current_business_id();
  if v_id is null then
    raise exception 'Tenés que iniciar sesión';
  end if;
  return v_id;
end;
$$;

create or replace function public.business_payload(p_business public.businesses)
returns jsonb
language sql
stable
as $$
  select jsonb_build_object(
    'id', p_business.id,
    'code', p_business.code,
    'name', p_business.name
  );
$$;

create or replace function public.staff_session_payload(
  p_token uuid,
  p_expires timestamptz,
  p_staff public.staff
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_business public.businesses;
begin
  select * into v_business from public.businesses where id = p_staff.business_id;
  return jsonb_build_object(
    'token', p_token,
    'expires_at', p_expires,
    'staff', jsonb_build_object(
      'id', p_staff.id,
      'name', p_staff.name,
      'role', p_staff.role
    ),
    'business', case
      when v_business.id is null then null
      else public.business_payload(v_business)
    end
  );
end;
$$;

create or replace function public.default_pos_settings_data(p_name text)
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object(
    'businessName', coalesce(nullif(trim(p_name), ''), 'Ventas'),
    'tagline', 'Punto de venta',
    'lowStockThreshold', 5,
    'receiptFooter', 'Comprobante interno, no fiscal',
    'enabledPayments', jsonb_build_array('efectivo', 'debito', 'credito', 'transferencia'),
    'showScanHints', true,
    'defaultCategory', 'General',
    'suggestedCategories', jsonb_build_array('Bebidas', 'Golosinas', 'Snacks', 'Almacén', 'General'),
    'defaultStock', 1,
    'showRestoreExamples', true,
    'cashShiftsEnabled', true,
    'kioskModeEnabled', false,
    'autoPrintReceipt', true,
    'discountsEnabled', true,
    'maxDiscountPercent', 50,
    'requirePinAbovePercent', 10
  );
$$;

-- Auto-asigna business_id en inserts directos (productos).
create or replace function public.set_row_business_id()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_biz uuid := public.current_business_id();
begin
  if new.business_id is null then
    if v_biz is null then
      raise exception 'Tenés que iniciar sesión';
    end if;
    new.business_id := v_biz;
  elsif v_biz is not null and new.business_id is distinct from v_biz then
    raise exception 'Negocio inválido';
  end if;
  return new;
end;
$$;

drop trigger if exists products_set_business_id on public.products;
create trigger products_set_business_id
before insert on public.products
for each row
execute function public.set_row_business_id();

-- =============================================================================
-- Auth / businesses RPCs
-- =============================================================================

create or replace function public.resolve_business(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text;
  v_business public.businesses;
begin
  v_code := public.normalize_business_code(p_code);
  if v_code is null or length(v_code) < 3 or length(v_code) > 16 then
    return null;
  end if;

  select * into v_business
  from public.businesses
  where code = v_code;

  if v_business.id is null then
    return null;
  end if;

  return public.business_payload(v_business);
end;
$$;

drop function if exists public.list_staff_for_login();

create or replace function public.list_staff_for_login(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text;
  v_business_id uuid;
begin
  v_code := public.normalize_business_code(p_code);
  if v_code is null or length(v_code) < 3 then
    return '[]'::jsonb;
  end if;

  select id into v_business_id
  from public.businesses
  where code = v_code;

  if v_business_id is null then
    return '[]'::jsonb;
  end if;

  return coalesce(
    (
      select jsonb_agg(
        jsonb_build_object(
          'id', s.id,
          'name', s.name,
          'role', s.role
        )
        order by s.name
      )
      from public.staff s
      where s.active
        and s.business_id = v_business_id
    ),
    '[]'::jsonb
  );
end;
$$;

create or replace function public.create_business(
  p_code text,
  p_name text,
  p_admin_name text,
  p_pin text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text;
  v_biz_name text;
  v_admin_name text;
  v_business public.businesses;
  v_staff public.staff;
  v_token uuid;
  v_expires timestamptz := now() + interval '12 hours';
begin
  v_code := public.normalize_business_code(p_code);
  if v_code is null or length(v_code) < 3 or length(v_code) > 16 then
    raise exception 'El código del negocio tiene que tener entre 3 y 16 letras o números';
  end if;

  v_biz_name := trim(coalesce(p_name, ''));
  if v_biz_name = '' or length(v_biz_name) > 80 then
    raise exception 'Ingresá un nombre de negocio válido';
  end if;

  v_admin_name := trim(coalesce(p_admin_name, ''));
  if v_admin_name = '' or length(v_admin_name) > 60 then
    raise exception 'Ingresá un nombre válido';
  end if;

  perform public.validate_staff_pin(p_pin);

  if exists (select 1 from public.businesses where code = v_code) then
    raise exception 'Ya existe un negocio con ese código';
  end if;

  insert into public.businesses (code, name)
  values (v_code, v_biz_name)
  returning * into v_business;

  insert into public.pos_settings (business_id, data)
  values (v_business.id, public.default_pos_settings_data(v_biz_name));

  insert into public.staff (business_id, name, role, pin_hash, active)
  values (v_business.id, v_admin_name, 'admin', public.hash_staff_pin(p_pin), true)
  returning * into v_staff;

  insert into public.staff_sessions (staff_id, expires_at)
  values (v_staff.id, v_expires)
  returning token into v_token;

  return public.staff_session_payload(v_token, v_expires, v_staff);
end;
$$;

-- Compat: si no hay negocios, crea DEMO; si ya hay staff, error.
create or replace function public.create_first_admin(p_name text, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_demo public.businesses;
begin
  if exists (select 1 from public.staff) then
    raise exception 'Ya hay usuarios. Iniciá sesión con un administrador.';
  end if;

  select * into v_demo from public.businesses where code = 'DEMO';
  if v_demo.id is null then
    return public.create_business('DEMO', 'Demo', p_name, p_pin);
  end if;

  -- DEMO existe (migración) pero sin staff: crear admin ahí.
  return public.create_business(
    'DEMO' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 4),
    'Demo',
    p_name,
    p_pin
  );
end;
$$;

-- Fix create_first_admin: when DEMO exists empty of staff, add admin to DEMO instead of random code.
create or replace function public.create_first_admin(p_name text, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
  v_demo uuid;
  v_staff public.staff;
  v_token uuid;
  v_expires timestamptz := now() + interval '12 hours';
begin
  if exists (select 1 from public.staff) then
    raise exception 'Ya hay usuarios. Iniciá sesión con un administrador.';
  end if;

  v_name := trim(p_name);
  if v_name = '' or length(v_name) > 60 then
    raise exception 'Ingresá un nombre válido';
  end if;
  perform public.validate_staff_pin(p_pin);

  select id into v_demo from public.businesses where code = 'DEMO';
  if v_demo is null then
    return public.create_business('DEMO', 'Demo', v_name, p_pin);
  end if;

  insert into public.pos_settings (business_id, data)
  values (v_demo, public.default_pos_settings_data('Demo'))
  on conflict (business_id) do nothing;

  insert into public.staff (business_id, name, role, pin_hash, active)
  values (v_demo, v_name, 'admin', public.hash_staff_pin(p_pin), true)
  returning * into v_staff;

  insert into public.staff_sessions (staff_id, expires_at)
  values (v_staff.id, v_expires)
  returning token into v_token;

  return public.staff_session_payload(v_token, v_expires, v_staff);
end;
$$;

create or replace function public.staff_login(p_staff_id uuid, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_staff public.staff;
  v_token uuid;
  v_expires timestamptz := now() + interval '12 hours';
begin
  perform public.validate_staff_pin(p_pin);

  select * into v_staff
  from public.staff
  where id = p_staff_id and active;

  if v_staff.id is null then
    raise exception 'Usuario no encontrado';
  end if;

  if v_staff.pin_hash is distinct from extensions.crypt(p_pin, v_staff.pin_hash) then
    raise exception 'PIN incorrecto';
  end if;

  delete from public.staff_sessions
  where staff_id = v_staff.id
     or expires_at <= now();

  insert into public.staff_sessions (staff_id, expires_at)
  values (v_staff.id, v_expires)
  returning token into v_token;

  return public.staff_session_payload(v_token, v_expires, v_staff);
end;
$$;

create or replace function public.staff_me()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_staff public.staff;
  v_token uuid := public.staff_session_token();
  v_expires timestamptz;
begin
  if v_token is null then
    return null;
  end if;

  select s.*, sess.expires_at
  into v_staff.id, v_staff.business_id, v_staff.name, v_staff.role, v_staff.pin_hash,
       v_staff.active, v_staff.created_at, v_staff.updated_at, v_expires
  from public.staff_sessions sess
  join public.staff s on s.id = sess.staff_id
  where sess.token = v_token
    and sess.expires_at > now()
    and s.active;

  if v_staff.id is null then
    delete from public.staff_sessions where token = v_token;
    return null;
  end if;

  return public.staff_session_payload(v_token, v_expires, v_staff);
end;
$$;


create or replace function public.staff_me()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_staff public.staff;
  v_token uuid := public.staff_session_token();
  v_expires timestamptz;
begin
  if v_token is null then
    return null;
  end if;

  select s.id, s.business_id, s.name, s.role, s.pin_hash, s.active, s.created_at, s.updated_at,
         sess.expires_at
  into v_staff.id, v_staff.business_id, v_staff.name, v_staff.role, v_staff.pin_hash,
       v_staff.active, v_staff.created_at, v_staff.updated_at, v_expires
  from public.staff_sessions sess
  join public.staff s on s.id = sess.staff_id
  where sess.token = v_token
    and sess.expires_at > now()
    and s.active;

  if v_staff.id is null then
    delete from public.staff_sessions where token = v_token;
    return null;
  end if;

  return public.staff_session_payload(v_token, v_expires, v_staff);
end;
$$;

create or replace function public.staff_list_admin()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_biz uuid;
begin
  perform public.require_admin();
  v_biz := public.require_business();
  return coalesce(
    (
      select jsonb_agg(
        jsonb_build_object(
          'id', s.id,
          'name', s.name,
          'role', s.role,
          'active', s.active,
          'created_at', s.created_at
        )
        order by s.name
      )
      from public.staff s
      where s.business_id = v_biz
    ),
    '[]'::jsonb
  );
end;
$$;

create or replace function public.staff_upsert(
  p_id uuid,
  p_name text,
  p_role text,
  p_pin text,
  p_active boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
  v_role public.staff_role;
  v_staff public.staff;
  v_admin_count integer;
  v_biz uuid;
begin
  perform public.require_admin();
  v_biz := public.require_business();
  v_name := trim(p_name);
  if v_name = '' or length(v_name) > 60 then
    raise exception 'Ingresá un nombre válido';
  end if;

  if p_role not in ('admin', 'cajero') then
    raise exception 'Rol inválido';
  end if;
  v_role := p_role::public.staff_role;

  if p_id is null then
    if p_pin is null then
      raise exception 'Ingresá un PIN para el usuario nuevo';
    end if;
    perform public.validate_staff_pin(p_pin);
    insert into public.staff (business_id, name, role, pin_hash, active)
    values (v_biz, v_name, v_role, public.hash_staff_pin(p_pin), coalesce(p_active, true))
    returning * into v_staff;
  else
    select * into v_staff
    from public.staff
    where id = p_id and business_id = v_biz;
    if v_staff.id is null then
      raise exception 'Usuario no encontrado';
    end if;

    if v_staff.role = 'admin' and (v_role = 'cajero' or coalesce(p_active, true) = false) then
      select count(*) into v_admin_count
      from public.staff
      where role = 'admin' and active and id <> p_id and business_id = v_biz;
      if v_admin_count = 0 then
        raise exception 'Tiene que quedar al menos un administrador activo';
      end if;
    end if;

    if p_pin is not null and length(trim(p_pin)) > 0 then
      perform public.validate_staff_pin(p_pin);
      update public.staff
      set
        name = v_name,
        role = v_role,
        active = coalesce(p_active, active),
        pin_hash = public.hash_staff_pin(p_pin),
        updated_at = now()
      where id = p_id and business_id = v_biz
      returning * into v_staff;
    else
      update public.staff
      set
        name = v_name,
        role = v_role,
        active = coalesce(p_active, active),
        updated_at = now()
      where id = p_id and business_id = v_biz
      returning * into v_staff;
    end if;

    if coalesce(p_active, true) = false then
      delete from public.staff_sessions where staff_id = p_id;
    end if;
  end if;

  return jsonb_build_object(
    'id', v_staff.id,
    'name', v_staff.name,
    'role', v_staff.role,
    'active', v_staff.active,
    'created_at', v_staff.created_at
  );
end;
$$;

-- Settings helpers scoped
create or replace function public.cash_shifts_required()
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_enabled boolean;
  v_biz uuid := public.current_business_id();
begin
  if v_biz is null then
    return true;
  end if;
  select coalesce((data ->> 'cashShiftsEnabled')::boolean, true)
  into v_enabled
  from public.pos_settings
  where business_id = v_biz;
  return coalesce(v_enabled, true);
end;
$$;

create or replace function public.discounts_enabled()
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_enabled boolean;
  v_biz uuid := public.current_business_id();
begin
  if v_biz is null then
    return true;
  end if;
  select coalesce((data ->> 'discountsEnabled')::boolean, true)
  into v_enabled
  from public.pos_settings
  where business_id = v_biz;
  return coalesce(v_enabled, true);
end;
$$;

create or replace function public.max_discount_percent()
returns numeric
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_value numeric;
  v_biz uuid := public.current_business_id();
begin
  select coalesce((data ->> 'maxDiscountPercent')::numeric, 50)
  into v_value
  from public.pos_settings
  where business_id = v_biz;

  if v_value is null or v_value < 0 then
    return 0;
  end if;
  if v_value > 100 then
    return 100;
  end if;
  return v_value;
end;
$$;

create or replace function public.require_pin_above_percent()
returns numeric
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_value numeric;
  v_biz uuid := public.current_business_id();
begin
  select coalesce((data ->> 'requirePinAbovePercent')::numeric, 10)
  into v_value
  from public.pos_settings
  where business_id = v_biz;

  if v_value is null or v_value < 0 then
    return 0;
  end if;
  if v_value > 100 then
    return 100;
  end if;
  return v_value;
end;
$$;

create or replace function public.verify_admin_pin(p_pin text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin public.staff%rowtype;
  v_biz uuid;
begin
  perform public.require_staff();
  v_biz := public.require_business();
  perform public.validate_staff_pin(p_pin);

  for v_admin in
    select *
    from public.staff
    where role = 'admin'
      and active = true
      and business_id = v_biz
    order by created_at asc
  loop
    if v_admin.pin_hash is not distinct from extensions.crypt(p_pin, v_admin.pin_hash) then
      return v_admin.id;
    end if;
  end loop;

  raise exception 'PIN de administrador incorrecto';
end;
$$;


-- verify_admin_pin needs extensions for crypt
create or replace function public.verify_admin_pin(p_pin text)
returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_admin public.staff%rowtype;
  v_biz uuid;
begin
  perform public.require_staff();
  v_biz := public.require_business();
  perform public.validate_staff_pin(p_pin);

  for v_admin in
    select *
    from public.staff
    where role = 'admin'
      and active = true
      and business_id = v_biz
    order by created_at asc
  loop
    if v_admin.pin_hash is not distinct from extensions.crypt(p_pin, v_admin.pin_hash) then
      return v_admin.id;
    end if;
  end loop;

  raise exception 'PIN de administrador incorrecto';
end;
$$;

-- Shifts scoped
create or replace function public.shift_current()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_shift public.cash_shifts;
  v_biz uuid;
begin
  perform public.require_staff();
  v_biz := public.require_business();

  select * into v_shift
  from public.cash_shifts
  where status = 'open'
    and business_id = v_biz
  order by opened_at desc
  limit 1;

  if v_shift.id is null then
    return null;
  end if;

  return public.shift_payload(v_shift);
end;
$$;

create or replace function public.shift_open(p_opening_cash numeric)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_staff_id uuid;
  v_biz uuid;
  v_shift public.cash_shifts;
begin
  v_staff_id := public.require_staff();
  v_biz := public.require_business();

  if p_opening_cash is null or p_opening_cash < 0 then
    raise exception 'Ingresá el efectivo inicial (0 o más)';
  end if;

  if exists (
    select 1 from public.cash_shifts
    where status = 'open' and business_id = v_biz
  ) then
    raise exception 'Ya hay una caja abierta';
  end if;

  insert into public.cash_shifts (business_id, opened_by, opening_cash, status)
  values (v_biz, v_staff_id, round(p_opening_cash, 2), 'open')
  returning * into v_shift;

  return public.shift_payload(v_shift);
end;
$$;

create or replace function public.shift_close(p_closing_cash numeric, p_notes text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_staff_id uuid;
  v_biz uuid;
  v_shift public.cash_shifts;
  v_totals jsonb;
  v_expected numeric(12, 2);
  v_difference numeric(12, 2);
  v_notes text;
begin
  v_staff_id := public.require_staff();
  v_biz := public.require_business();

  if p_closing_cash is null or p_closing_cash < 0 then
    raise exception 'Ingresá el efectivo contado (0 o más)';
  end if;

  select * into v_shift
  from public.cash_shifts
  where status = 'open'
    and business_id = v_biz
  for update;

  if v_shift.id is null then
    raise exception 'No hay una caja abierta';
  end if;

  v_totals := public.shift_totals(v_shift.id);
  v_expected := round(v_shift.opening_cash + coalesce((v_totals ->> 'efectivo')::numeric, 0), 2);
  v_difference := round(p_closing_cash - v_expected, 2);
  v_notes := nullif(trim(coalesce(p_notes, '')), '');

  update public.cash_shifts
  set
    status = 'closed',
    closed_at = now(),
    closed_by = v_staff_id,
    closing_cash = round(p_closing_cash, 2),
    expected_cash = v_expected,
    cash_difference = v_difference,
    notes = v_notes
  where id = v_shift.id
  returning * into v_shift;

  return public.shift_payload(v_shift);
end;
$$;

create or replace function public.shift_list(p_limit integer default 30)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 30), 100));
  v_biz uuid;
begin
  perform public.require_staff();
  v_biz := public.require_business();

  return coalesce(
    (
      select jsonb_agg(payload order by opened_at desc)
      from (
        select public.shift_payload(cs.*) as payload, cs.opened_at
        from public.cash_shifts cs
        where cs.business_id = v_biz
        order by cs.opened_at desc
        limit v_limit
      ) listed
    ),
    '[]'::jsonb
  );
end;
$$;

create or replace function public.void_sale(p_sale_id uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin uuid;
  v_biz uuid;
  v_sale public.sales%rowtype;
  v_reason text;
  v_item record;
begin
  v_admin := public.require_admin();
  v_biz := public.require_business();
  v_reason := trim(coalesce(p_reason, ''));

  if length(v_reason) < 3 then
    raise exception 'Ingresá un motivo de al menos 3 caracteres';
  end if;
  if length(v_reason) > 200 then
    raise exception 'El motivo es demasiado largo';
  end if;

  select * into v_sale
  from public.sales
  where id = p_sale_id
    and business_id = v_biz
  for update;

  if v_sale.id is null then
    raise exception 'No se encontró el ticket';
  end if;

  if v_sale.status = 'voided' then
    raise exception 'Ese ticket ya está anulado';
  end if;

  for v_item in
    select product_id, quantity
    from public.sale_items
    where sale_id = v_sale.id
      and product_id is not null
  loop
    update public.products
    set stock = stock + v_item.quantity
    where id = v_item.product_id
      and business_id = v_biz;
  end loop;

  update public.sales
  set
    status = 'voided',
    voided_at = now(),
    voided_by = v_admin,
    void_reason = v_reason
  where id = v_sale.id
  returning * into v_sale;

  return jsonb_build_object(
    'id', v_sale.id,
    'number', v_sale.number,
    'status', v_sale.status,
    'voided_at', v_sale.voided_at,
    'void_reason', v_sale.void_reason,
    'voided_by', v_admin
  );
end;
$$;


-- Checkout scoped (última firma: descuentos + client_id)
create or replace function public.checkout_sale(
  p_items jsonb,
  p_payment_method text,
  p_amount_received numeric default null,
  p_discount_amount numeric default null,
  p_discount_percent numeric default null,
  p_admin_pin text default null,
  p_client_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_staff_id uuid;
  v_biz uuid;
  v_shift_id uuid;
  v_item jsonb;
  v_product public.products%rowtype;
  v_quantity integer;
  v_subtotal numeric(12, 2) := 0;
  v_discount numeric(12, 2) := 0;
  v_discount_percent numeric(5, 2) := null;
  v_total numeric(12, 2) := 0;
  v_change numeric(12, 2);
  v_sale public.sales%rowtype;
  v_items jsonb := '[]'::jsonb;
  v_require_shift boolean;
  v_has_amount boolean;
  v_has_percent boolean;
  v_effective_pct numeric(8, 4) := 0;
  v_max_pct numeric;
  v_pin_above numeric;
  v_authorized_by uuid := null;
  v_client_id text;
begin
  v_staff_id := public.require_staff();
  v_biz := public.require_business();

  v_client_id := nullif(trim(coalesce(p_client_id, '')), '');
  if v_client_id is not null then
    if length(v_client_id) < 8 or length(v_client_id) > 80 then
      raise exception 'El identificador de cobro no es válido';
    end if;
    perform pg_advisory_xact_lock(hashtext(v_biz::text || ':' || v_client_id));

    select * into v_sale
    from public.sales
    where client_id = v_client_id
      and business_id = v_biz;

    if found then
      return public.sale_checkout_payload(v_sale, v_staff_id);
    end if;
  end if;

  v_require_shift := public.cash_shifts_required();

  if v_require_shift then
    select id into v_shift_id
    from public.cash_shifts
    where status = 'open'
      and business_id = v_biz
    order by opened_at desc
    limit 1;

    if v_shift_id is null then
      raise exception 'Tenés que abrir la caja antes de cobrar';
    end if;
  else
    v_shift_id := null;
  end if;

  if p_payment_method not in ('efectivo', 'debito', 'credito', 'transferencia') then
    raise exception 'Medio de pago inválido';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'El ticket está vacío';
  end if;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_quantity := (v_item ->> 'quantity')::integer;
    if v_quantity is null or v_quantity <= 0 then
      raise exception 'Cantidad inválida';
    end if;

    select * into v_product
    from public.products
    where id = (v_item ->> 'product_id')::uuid
      and business_id = v_biz
    for update;

    if not found then
      raise exception 'Hay un producto del ticket que ya no está en el catálogo';
    end if;

    if v_product.stock < v_quantity then
      raise exception 'No alcanza el stock de %', v_product.name;
    end if;

    update public.products
    set stock = stock - v_quantity
    where id = v_product.id;

    v_subtotal := v_subtotal + round(v_product.price * v_quantity, 2);
    v_items := v_items || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_product.id,
        'barcode', v_product.barcode,
        'name', v_product.name,
        'unit_price', v_product.price,
        'quantity', v_quantity
      )
    );
  end loop;

  v_subtotal := round(v_subtotal, 2);

  v_has_amount := p_discount_amount is not null and p_discount_amount > 0;
  v_has_percent := p_discount_percent is not null and p_discount_percent > 0;

  if v_has_amount and v_has_percent then
    raise exception 'Usá descuento por porcentaje o por monto, no los dos';
  end if;

  if v_has_amount or v_has_percent then
    if not public.discounts_enabled() then
      raise exception 'Los descuentos están deshabilitados';
    end if;

    if v_has_percent then
      if p_discount_percent > 100 then
        raise exception 'El descuento no puede superar el 100%%';
      end if;
      v_discount_percent := round(p_discount_percent, 2);
      v_discount := round(v_subtotal * v_discount_percent / 100.0, 2);
    else
      v_discount := round(p_discount_amount, 2);
      if v_discount > v_subtotal then
        raise exception 'El descuento no puede ser mayor que el subtotal';
      end if;
      if v_subtotal > 0 then
        v_discount_percent := round((v_discount / v_subtotal) * 100.0, 2);
      else
        v_discount_percent := 0;
      end if;
    end if;

    if v_discount > v_subtotal then
      v_discount := v_subtotal;
    end if;

    if v_subtotal > 0 then
      v_effective_pct := round((v_discount / v_subtotal) * 100.0, 4);
    else
      v_effective_pct := 0;
    end if;

    v_max_pct := public.max_discount_percent();
    v_pin_above := public.require_pin_above_percent();

    if v_effective_pct > v_max_pct then
      raise exception 'El descuento supera el máximo permitido (%)%%', v_max_pct;
    end if;

    if v_effective_pct > v_pin_above then
      if public.current_staff_role() = 'admin' then
        v_authorized_by := v_staff_id;
      else
        if p_admin_pin is null or trim(p_admin_pin) = '' then
          raise exception 'Este descuento requiere PIN de administrador';
        end if;
        v_authorized_by := public.verify_admin_pin(p_admin_pin);
      end if;
    end if;
  else
    v_discount := 0;
    v_discount_percent := null;
  end if;

  v_total := round(v_subtotal - v_discount, 2);
  if v_total < 0 then
    v_total := 0;
  end if;

  if p_payment_method = 'efectivo' then
    if p_amount_received is null or p_amount_received < v_total then
      raise exception 'El monto recibido no alcanza';
    end if;
    v_change := round(p_amount_received - v_total, 2);
  else
    p_amount_received := null;
    v_change := null;
  end if;

  insert into public.sales (
    business_id,
    total,
    subtotal,
    discount_amount,
    discount_percent,
    discount_authorized_by,
    payment_method,
    amount_received,
    change_amount,
    shift_id,
    client_id
  )
  values (
    v_biz,
    v_total,
    v_subtotal,
    v_discount,
    v_discount_percent,
    v_authorized_by,
    p_payment_method,
    p_amount_received,
    v_change,
    v_shift_id,
    v_client_id
  )
  returning * into v_sale;

  insert into public.sale_items (sale_id, product_id, barcode, name, unit_price, quantity)
  select
    v_sale.id,
    (item ->> 'product_id')::uuid,
    item ->> 'barcode',
    item ->> 'name',
    (item ->> 'unit_price')::numeric,
    (item ->> 'quantity')::integer
  from jsonb_array_elements(v_items) as item;

  return jsonb_build_object(
    'id', v_sale.id,
    'number', v_sale.number,
    'created_at', v_sale.created_at,
    'total', v_sale.total,
    'subtotal', v_sale.subtotal,
    'discount_amount', v_sale.discount_amount,
    'discount_percent', v_sale.discount_percent,
    'discount_authorized_by', v_sale.discount_authorized_by,
    'payment_method', v_sale.payment_method,
    'amount_received', v_sale.amount_received,
    'change_amount', v_sale.change_amount,
    'shift_id', v_sale.shift_id,
    'client_id', v_sale.client_id,
    'items', v_items,
    'staff_id', v_staff_id,
    'replayed', false
  );
end;
$$;


create or replace function public.adjust_stock(
  p_product_id uuid,
  p_kind text,
  p_quantity integer,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin uuid;
  v_biz uuid;
  v_admin_name text;
  v_product public.products%rowtype;
  v_kind public.stock_movement_kind;
  v_reason text;
  v_before integer;
  v_after integer;
  v_row public.stock_movements%rowtype;
begin
  v_admin := public.require_admin();
  v_biz := public.require_business();

  select name into v_admin_name
  from public.staff
  where id = v_admin;

  if p_kind is null or p_kind not in ('entrada', 'merma') then
    raise exception 'El tipo de ajuste tiene que ser entrada o merma';
  end if;
  v_kind := p_kind::public.stock_movement_kind;

  if p_quantity is null or p_quantity <= 0 then
    raise exception 'La cantidad tiene que ser un entero mayor a 0';
  end if;
  if p_quantity > 999999 then
    raise exception 'La cantidad es demasiado grande';
  end if;

  v_reason := nullif(trim(coalesce(p_reason, '')), '');
  if v_kind = 'merma' then
    if v_reason is null or length(v_reason) < 3 then
      raise exception 'Ingresá un motivo de al menos 3 caracteres';
    end if;
  end if;
  if v_reason is not null and length(v_reason) > 200 then
    raise exception 'El motivo es demasiado largo';
  end if;

  select * into v_product
  from public.products
  where id = p_product_id
    and business_id = v_biz
  for update;

  if v_product.id is null then
    raise exception 'No se encontró el producto';
  end if;

  v_before := v_product.stock;

  if v_kind = 'entrada' then
    v_after := v_before + p_quantity;
  else
    if v_before < p_quantity then
      raise exception 'No alcanza el stock de % (hay %)', v_product.name, v_before;
    end if;
    v_after := v_before - p_quantity;
  end if;

  update public.products
  set stock = v_after
  where id = v_product.id;

  insert into public.stock_movements (
    business_id,
    product_id,
    product_name,
    product_barcode,
    kind,
    quantity,
    stock_before,
    stock_after,
    reason,
    source,
    created_by
  )
  values (
    v_biz,
    v_product.id,
    v_product.name,
    v_product.barcode,
    v_kind,
    p_quantity,
    v_before,
    v_after,
    v_reason,
    'ajuste',
    v_admin
  )
  returning * into v_row;

  return jsonb_build_object(
    'id', v_row.id,
    'product_id', v_row.product_id,
    'product_name', v_row.product_name,
    'product_barcode', v_row.product_barcode,
    'kind', v_row.kind,
    'quantity', v_row.quantity,
    'stock_before', v_row.stock_before,
    'stock_after', v_row.stock_after,
    'reason', v_row.reason,
    'source', v_row.source,
    'created_at', v_row.created_at,
    'created_by', jsonb_build_object(
      'id', v_admin,
      'name', coalesce(v_admin_name, '')
    )
  );
end;
$$;

create or replace function public.list_stock_movements(
  p_product_id uuid default null,
  p_limit integer default 50
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_limit integer;
  v_result jsonb;
  v_biz uuid;
begin
  perform public.require_staff();
  v_biz := public.require_business();
  v_limit := greatest(1, least(coalesce(p_limit, 50), 200));

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', m.id,
        'product_id', m.product_id,
        'product_name', m.product_name,
        'product_barcode', m.product_barcode,
        'kind', m.kind,
        'quantity', m.quantity,
        'stock_before', m.stock_before,
        'stock_after', m.stock_after,
        'reason', m.reason,
        'source', coalesce(m.source, 'ajuste'),
        'created_at', m.created_at,
        'created_by', jsonb_build_object(
          'id', s.id,
          'name', coalesce(s.name, '')
        )
      )
      order by m.created_at desc
    ),
    '[]'::jsonb
  )
  into v_result
  from (
    select *
    from public.stock_movements
    where business_id = v_biz
      and (p_product_id is null or product_id = p_product_id)
    order by created_at desc
    limit v_limit
  ) m
  left join public.staff s on s.id = m.created_by;

  return v_result;
end;
$$;

create or replace function public.apply_inventory_count(
  p_counts jsonb,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin uuid;
  v_biz uuid;
  v_admin_name text;
  v_reason text;
  v_item jsonb;
  v_product public.products%rowtype;
  v_counted integer;
  v_before integer;
  v_after integer;
  v_delta integer;
  v_kind public.stock_movement_kind;
  v_row public.stock_movements%rowtype;
  v_movements jsonb := '[]'::jsonb;
  v_counted_n integer := 0;
  v_adjusted_n integer := 0;
  v_unchanged_n integer := 0;
begin
  v_admin := public.require_admin();
  v_biz := public.require_business();

  select name into v_admin_name
  from public.staff
  where id = v_admin;

  v_reason := trim(coalesce(p_reason, ''));
  if length(v_reason) < 3 then
    raise exception 'Ingresá un motivo de al menos 3 caracteres';
  end if;
  if length(v_reason) > 200 then
    raise exception 'El motivo es demasiado largo';
  end if;

  if p_counts is null or jsonb_typeof(p_counts) <> 'array' or jsonb_array_length(p_counts) = 0 then
    raise exception 'No hay productos contados para aplicar';
  end if;

  for v_item in select * from jsonb_array_elements(p_counts)
  loop
    v_counted_n := v_counted_n + 1;
    v_counted := (v_item ->> 'counted')::integer;

    if v_counted is null or v_counted < 0 then
      raise exception 'El conteo tiene que ser un entero de 0 para arriba';
    end if;
    if v_counted > 999999 then
      raise exception 'El conteo es demasiado grande';
    end if;

    select * into v_product
    from public.products
    where id = (v_item ->> 'product_id')::uuid
      and business_id = v_biz
    for update;

    if not found then
      raise exception 'Hay un producto del conteo que ya no está en el catálogo';
    end if;

    v_before := v_product.stock;
    v_after := v_counted;

    if v_after = v_before then
      v_unchanged_n := v_unchanged_n + 1;
      continue;
    end if;

    v_delta := abs(v_after - v_before);
    if v_after > v_before then
      v_kind := 'entrada';
    else
      v_kind := 'merma';
    end if;

    update public.products
    set stock = v_after
    where id = v_product.id;

    insert into public.stock_movements (
      business_id,
      product_id,
      product_name,
      product_barcode,
      kind,
      quantity,
      stock_before,
      stock_after,
      reason,
      source,
      created_by
    )
    values (
      v_biz,
      v_product.id,
      v_product.name,
      v_product.barcode,
      v_kind,
      v_delta,
      v_before,
      v_after,
      v_reason,
      'inventario',
      v_admin
    )
    returning * into v_row;

    v_adjusted_n := v_adjusted_n + 1;
    v_movements := v_movements || jsonb_build_array(
      jsonb_build_object(
        'id', v_row.id,
        'product_id', v_row.product_id,
        'product_name', v_row.product_name,
        'product_barcode', v_row.product_barcode,
        'kind', v_row.kind,
        'quantity', v_row.quantity,
        'stock_before', v_row.stock_before,
        'stock_after', v_row.stock_after,
        'reason', v_row.reason,
        'source', v_row.source,
        'created_at', v_row.created_at,
        'created_by', jsonb_build_object(
          'id', v_admin,
          'name', coalesce(v_admin_name, '')
        )
      )
    );
  end loop;

  return jsonb_build_object(
    'counted', v_counted_n,
    'adjusted', v_adjusted_n,
    'unchanged', v_unchanged_n,
    'reason', v_reason,
    'movements', v_movements
  );
end;
$$;

-- =============================================================================
-- RLS
-- =============================================================================

alter table public.businesses enable row level security;

drop policy if exists businesses_select on public.businesses;
create policy businesses_select on public.businesses
  for select to anon, authenticated
  using (id = public.current_business_id());

drop policy if exists businesses_write on public.businesses;
create policy businesses_write on public.businesses
  for all to anon, authenticated
  using (false)
  with check (false);

drop policy if exists products_select on public.products;
drop policy if exists products_write on public.products;
create policy products_select on public.products
  for select to anon, authenticated
  using (
    public.current_staff_id() is not null
    and business_id = public.current_business_id()
  );
create policy products_write on public.products
  for all to anon, authenticated
  using (
    public.current_staff_role() = 'admin'
    and business_id = public.current_business_id()
  )
  with check (
    public.current_staff_role() = 'admin'
    and business_id = public.current_business_id()
  );

drop policy if exists sales_select on public.sales;
drop policy if exists sales_insert on public.sales;
create policy sales_select on public.sales
  for select to anon, authenticated
  using (
    public.current_staff_id() is not null
    and business_id = public.current_business_id()
  );
create policy sales_insert on public.sales
  for insert to anon, authenticated
  with check (
    public.current_staff_id() is not null
    and business_id = public.current_business_id()
  );

drop policy if exists sale_items_select on public.sale_items;
drop policy if exists sale_items_insert on public.sale_items;
create policy sale_items_select on public.sale_items
  for select to anon, authenticated
  using (
    public.current_staff_id() is not null
    and exists (
      select 1 from public.sales s
      where s.id = sale_id
        and s.business_id = public.current_business_id()
    )
  );
create policy sale_items_insert on public.sale_items
  for insert to anon, authenticated
  with check (
    public.current_staff_id() is not null
    and exists (
      select 1 from public.sales s
      where s.id = sale_id
        and s.business_id = public.current_business_id()
    )
  );

drop policy if exists pos_settings_select on public.pos_settings;
drop policy if exists pos_settings_write on public.pos_settings;
drop policy if exists pos_settings_all on public.pos_settings;
create policy pos_settings_select on public.pos_settings
  for select to anon, authenticated
  using (
    public.current_staff_id() is not null
    and business_id = public.current_business_id()
  );
create policy pos_settings_write on public.pos_settings
  for all to anon, authenticated
  using (
    public.current_staff_role() = 'admin'
    and business_id = public.current_business_id()
  )
  with check (
    public.current_staff_role() = 'admin'
    and business_id = public.current_business_id()
  );

drop policy if exists cash_shifts_select on public.cash_shifts;
drop policy if exists cash_shifts_write on public.cash_shifts;
create policy cash_shifts_select on public.cash_shifts
  for select to anon, authenticated
  using (
    public.current_staff_id() is not null
    and business_id = public.current_business_id()
  );
create policy cash_shifts_write on public.cash_shifts
  for all to anon, authenticated
  using (false)
  with check (false);

drop policy if exists stock_movements_select on public.stock_movements;
drop policy if exists stock_movements_write on public.stock_movements;
create policy stock_movements_select on public.stock_movements
  for select to anon, authenticated
  using (
    public.current_staff_id() is not null
    and business_id = public.current_business_id()
  );
create policy stock_movements_write on public.stock_movements
  for all to anon, authenticated
  using (false)
  with check (false);

grant select on public.businesses to anon, authenticated;

revoke all on function public.normalize_business_code(text) from public;
revoke all on function public.current_business_id() from public;
revoke all on function public.require_business() from public;
revoke all on function public.resolve_business(text) from public;
revoke all on function public.list_staff_for_login(text) from public;
revoke all on function public.create_business(text, text, text, text) from public;
revoke all on function public.create_first_admin(text, text) from public;
revoke all on function public.staff_login(uuid, text) from public;
revoke all on function public.staff_me() from public;
revoke all on function public.staff_list_admin() from public;
revoke all on function public.staff_upsert(uuid, text, text, text, boolean) from public;
revoke all on function public.checkout_sale(jsonb, text, numeric, numeric, numeric, text, text) from public;
revoke all on function public.shift_current() from public;
revoke all on function public.shift_open(numeric) from public;
revoke all on function public.shift_close(numeric, text) from public;
revoke all on function public.shift_list(integer) from public;
revoke all on function public.void_sale(uuid, text) from public;
revoke all on function public.adjust_stock(uuid, text, integer, text) from public;
revoke all on function public.list_stock_movements(uuid, integer) from public;
revoke all on function public.apply_inventory_count(jsonb, text) from public;
revoke all on function public.cash_shifts_required() from public;
revoke all on function public.verify_admin_pin(text) from public;

grant execute on function public.normalize_business_code(text) to anon, authenticated;
grant execute on function public.current_business_id() to anon, authenticated;
grant execute on function public.require_business() to anon, authenticated;
grant execute on function public.resolve_business(text) to anon, authenticated;
grant execute on function public.list_staff_for_login(text) to anon, authenticated;
grant execute on function public.create_business(text, text, text, text) to anon, authenticated;
grant execute on function public.create_first_admin(text, text) to anon, authenticated;
grant execute on function public.staff_login(uuid, text) to anon, authenticated;
grant execute on function public.staff_me() to anon, authenticated;
grant execute on function public.staff_list_admin() to anon, authenticated;
grant execute on function public.staff_upsert(uuid, text, text, text, boolean) to anon, authenticated;
grant execute on function public.checkout_sale(jsonb, text, numeric, numeric, numeric, text, text) to anon, authenticated;
grant execute on function public.shift_current() to anon, authenticated;
grant execute on function public.shift_open(numeric) to anon, authenticated;
grant execute on function public.shift_close(numeric, text) to anon, authenticated;
grant execute on function public.shift_list(integer) to anon, authenticated;
grant execute on function public.void_sale(uuid, text) to anon, authenticated;
grant execute on function public.adjust_stock(uuid, text, integer, text) to anon, authenticated;
grant execute on function public.list_stock_movements(uuid, integer) to anon, authenticated;
grant execute on function public.apply_inventory_count(jsonb, text) to anon, authenticated;
grant execute on function public.cash_shifts_required() to anon, authenticated;
grant execute on function public.verify_admin_pin(text) to anon, authenticated;

