-- Monetización v1: trial 14 días → Free limitado o Pro.
-- Pegá este archivo en Supabase → SQL Editor → Run (después de 018).

alter table public.businesses
  add column if not exists plan text,
  add column if not exists trial_ends_at timestamptz,
  add column if not exists plan_updated_at timestamptz;

update public.businesses
set plan = coalesce(plan, 'free')
where plan is null;

alter table public.businesses
  alter column plan set default 'free',
  alter column plan set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'businesses_plan_check'
  ) then
    alter table public.businesses
      add constraint businesses_plan_check check (plan in ('free', 'pro'));
  end if;
end $$;

-- DEMO siempre Pro.
update public.businesses
set
  plan = 'pro',
  trial_ends_at = null,
  plan_updated_at = coalesce(plan_updated_at, now())
where code = 'DEMO';

-- Negocios ya existentes (no DEMO): una ventana de trial de 14 días al activar billing.
update public.businesses
set
  trial_ends_at = now() + interval '14 days',
  plan_updated_at = coalesce(plan_updated_at, now())
where code is distinct from 'DEMO'
  and trial_ends_at is null
  and plan is distinct from 'pro';

create or replace function public.business_plan_status(p_business_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_plan text;
  v_trial timestamptz;
  v_code text;
begin
  if p_business_id is null then
    return 'free';
  end if;

  select plan, trial_ends_at, code
  into v_plan, v_trial, v_code
  from public.businesses
  where id = p_business_id;

  if v_code is null then
    return 'free';
  end if;

  if v_code = 'DEMO' or v_plan = 'pro' then
    return 'pro';
  end if;

  if v_trial is not null and v_trial > now() then
    return 'trial';
  end if;

  return 'free';
end;
$$;

create or replace function public.business_has_pro_access(p_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.business_plan_status(p_business_id) in ('pro', 'trial');
$$;

create or replace function public.build_business_entitlements(p_business_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_status text;
  v_trial timestamptz;
  v_pro boolean;
begin
  v_status := public.business_plan_status(p_business_id);
  select trial_ends_at into v_trial from public.businesses where id = p_business_id;
  v_pro := v_status in ('pro', 'trial');

  return jsonb_build_object(
    'status', v_status,
    'trial_ends_at', v_trial,
    'staff_limit', case when v_pro then null else 2 end,
    'features', jsonb_build_object(
      'inventory', v_pro,
      'audit', v_pro,
      'export', v_pro,
      'unlimited_staff', v_pro
    )
  );
end;
$$;

create or replace function public.get_business_entitlements()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  return public.build_business_entitlements(public.require_business());
end;
$$;

create or replace function public.require_pro_feature(p_feature text)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_biz uuid;
  v_status text;
begin
  v_biz := public.require_business();
  if public.business_has_pro_access(v_biz) then
    return;
  end if;

  v_status := public.business_plan_status(v_biz);
  if p_feature = 'inventory' then
    raise exception 'El inventario físico es del plan Pro. Tu plan actual es %.', v_status;
  elsif p_feature = 'audit' then
    raise exception 'La auditoría es del plan Pro. Tu plan actual es %.', v_status;
  elsif p_feature = 'unlimited_staff' then
    raise exception 'En el plan Free podés tener hasta 2 usuarios activos. Pasá a Pro para agregar más.';
  elsif p_feature = 'export' then
    raise exception 'Los exportes son del plan Pro. Tu plan actual es %.', v_status;
  else
    raise exception 'Esa función es del plan Pro. Tu plan actual es %.', v_status;
  end if;
end;
$$;

-- Incluye entitlements en cada sesión.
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
    end,
    'entitlements', public.build_business_entitlements(p_staff.business_id)
  );
end;
$$;

-- create_business: trial 14 días
create or replace function public.create_business(
  p_code text,
  p_name text,
  p_admin_name text,
  p_pin text,
  p_email text default null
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
  v_email text;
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

  v_email := public.normalize_email(p_email);
  perform public.validate_staff_pin(p_pin);

  if exists (select 1 from public.businesses where code = v_code) then
    raise exception 'Ya existe un negocio con ese código';
  end if;

  insert into public.businesses (code, name, email, plan, trial_ends_at, plan_updated_at)
  values (
    v_code,
    v_biz_name,
    v_email,
    'free',
    now() + interval '14 days',
    now()
  )
  returning * into v_business;

  insert into public.pos_settings (business_id, data)
  values (v_business.id, public.default_pos_settings_data(v_biz_name));

  insert into public.staff (business_id, name, role, pin_hash, active, email)
  values (v_business.id, v_admin_name, 'admin', public.hash_staff_pin(p_pin), true, v_email)
  returning * into v_staff;

  insert into public.staff_sessions (staff_id, expires_at)
  values (v_staff.id, v_expires)
  returning token into v_token;

  return public.staff_session_payload(v_token, v_expires, v_staff);
end;
$$;

-- staff_upsert: límite de 2 activos en Free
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
  v_active boolean;
  v_active_count integer;
  v_was_active boolean;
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
  v_active := coalesce(p_active, true);

  if p_id is null then
    if p_pin is null then
      raise exception 'Ingresá una contraseña para el usuario nuevo';
    end if;
    perform public.validate_staff_pin(p_pin);

    if v_active and not public.business_has_pro_access(v_biz) then
      select count(*) into v_active_count
      from public.staff
      where business_id = v_biz and active;
      if v_active_count >= 2 then
        perform public.require_pro_feature('unlimited_staff');
      end if;
    end if;

    insert into public.staff (business_id, name, role, pin_hash, active)
    values (v_biz, v_name, v_role, public.hash_staff_pin(p_pin), v_active)
    returning * into v_staff;
  else
    select * into v_staff
    from public.staff
    where id = p_id and business_id = v_biz;
    if v_staff.id is null then
      raise exception 'Usuario no encontrado';
    end if;

    v_was_active := v_staff.active;

    if v_staff.role = 'admin' and (v_role = 'cajero' or v_active = false) then
      select count(*) into v_admin_count
      from public.staff
      where role = 'admin' and active and id <> p_id and business_id = v_biz;
      if v_admin_count = 0 then
        raise exception 'Tiene que quedar al menos un administrador activo';
      end if;
    end if;

    if v_active and not v_was_active and not public.business_has_pro_access(v_biz) then
      select count(*) into v_active_count
      from public.staff
      where business_id = v_biz and active and id <> p_id;
      if v_active_count >= 2 then
        perform public.require_pro_feature('unlimited_staff');
      end if;
    end if;

    if p_pin is not null and length(trim(p_pin)) > 0 then
      perform public.validate_staff_pin(p_pin);
      update public.staff
      set
        name = v_name,
        role = v_role,
        active = v_active,
        pin_hash = public.hash_staff_pin(p_pin),
        updated_at = now()
      where id = p_id and business_id = v_biz
      returning * into v_staff;
    else
      update public.staff
      set
        name = v_name,
        role = v_role,
        active = v_active,
        updated_at = now()
      where id = p_id and business_id = v_biz
      returning * into v_staff;
    end if;

    if v_active = false then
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

-- list_audit_events: Pro
create or replace function public.list_audit_events(p_limit integer default 100)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_biz uuid;
  v_limit integer;
begin
  perform public.require_admin();
  perform public.require_pro_feature('audit');
  v_biz := public.require_business();
  v_limit := greatest(1, least(coalesce(p_limit, 100), 500));

  return coalesce(
    (
      select jsonb_agg(to_jsonb(t) order by t.created_at desc)
      from (
        select
          e.id,
          e.staff_id,
          e.staff_name,
          e.action,
          e.summary,
          e.details,
          e.created_at
        from public.audit_events e
        where e.business_id = v_biz
        order by e.created_at desc
        limit v_limit
      ) t
    ),
    '[]'::jsonb
  );
end;
$$;

-- apply_inventory_count: Pro (cuerpo = 017 + gate)
create or replace function public.apply_inventory_count(p_counts jsonb, p_reason text)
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
  v_admin := public.require_staff_allows('inventario');
  perform public.require_pro_feature('inventory');
  v_biz := public.require_business();
  select name into v_admin_name from public.staff where id = v_admin;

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
    where id = (v_item ->> 'product_id')::uuid and business_id = v_biz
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
    if v_after > v_before then v_kind := 'entrada'; else v_kind := 'merma'; end if;

    update public.products set stock = v_after where id = v_product.id;

    insert into public.stock_movements (
      business_id, product_id, product_name, product_barcode, kind, quantity,
      stock_before, stock_after, reason, source, created_by
    )
    values (
      v_biz, v_product.id, v_product.name, v_product.barcode, v_kind, v_delta,
      v_before, v_after, v_reason, 'inventario', v_admin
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
        'created_by', jsonb_build_object('id', v_admin, 'name', coalesce(v_admin_name, ''))
      )
    );
  end loop;

  perform public.log_audit_event(
    'inventory_apply',
    format(
      'Inventario · %s contados · %s ajustados',
      v_counted_n,
      v_adjusted_n
    ),
    jsonb_build_object(
      'counted', v_counted_n,
      'adjusted', v_adjusted_n,
      'unchanged', v_unchanged_n,
      'reason', v_reason
    )
  );

  return jsonb_build_object(
    'counted', v_counted_n,
    'adjusted', v_adjusted_n,
    'unchanged', v_unchanged_n,
    'reason', v_reason,
    'movements', v_movements
  );
end;
$$;

revoke all on function public.business_plan_status(uuid) from public;
revoke all on function public.business_has_pro_access(uuid) from public;
revoke all on function public.build_business_entitlements(uuid) from public;
revoke all on function public.get_business_entitlements() from public;
revoke all on function public.require_pro_feature(text) from public;
revoke all on function public.create_business(text, text, text, text, text) from public;
revoke all on function public.staff_upsert(uuid, text, text, text, boolean) from public;
revoke all on function public.list_audit_events(integer) from public;
revoke all on function public.apply_inventory_count(jsonb, text) from public;

grant execute on function public.get_business_entitlements() to anon, authenticated;
grant execute on function public.create_business(text, text, text, text, text) to anon, authenticated;
grant execute on function public.staff_upsert(uuid, text, text, text, boolean) to anon, authenticated;
grant execute on function public.list_audit_events(integer) to anon, authenticated;
grant execute on function public.apply_inventory_count(jsonb, text) to anon, authenticated;
