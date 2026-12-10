-- Sin plan Free usable: solo Trial Pro (14 días) o Pro pago.
-- Después del trial (o Pro vencido) el estado es 'expired' y se bloquean ventas.
-- Pegá este archivo en Supabase → SQL Editor → Run (después de 023).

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
  v_ends timestamptz;
  v_code text;
begin
  if p_business_id is null then
    return 'expired';
  end if;

  select plan, trial_ends_at, subscription_ends_at, code
  into v_plan, v_trial, v_ends, v_code
  from public.businesses
  where id = p_business_id;

  if v_code is null then
    return 'expired';
  end if;

  if v_code = 'DEMO' then
    return 'pro';
  end if;

  -- plan='pro' en storage: activo salvo que el período ya haya vencido.
  if v_plan = 'pro' then
    if v_ends is not null
       and (v_ends at time zone 'utc')::date < (now() at time zone 'utc')::date then
      return 'expired';
    end if;
    return 'pro';
  end if;

  -- plan='free' en storage = aún no suscripto (no es un tier usable).
  if v_trial is not null and v_trial > now() then
    return 'trial';
  end if;

  return 'expired';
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

-- True si no hay acceso operativo (trial terminado o Pro vencido).
create or replace function public.business_subscription_expired(p_business_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if p_business_id is null then
    return false;
  end if;
  return public.business_plan_status(p_business_id) = 'expired';
end;
$$;

create or replace function public.enforce_active_subscription_on_sale()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.business_subscription_expired(new.business_id) then
    raise exception 'Tu prueba o suscripción Pro venció. Suscribite para seguir cobrando.';
  end if;
  return new;
end;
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
  v_subscription_ends timestamptz;
  v_subscription_status text;
  v_pro boolean;
begin
  v_status := public.business_plan_status(p_business_id);
  select trial_ends_at, subscription_ends_at, subscription_status
  into v_trial, v_subscription_ends, v_subscription_status
  from public.businesses
  where id = p_business_id;
  v_pro := v_status in ('pro', 'trial');

  return jsonb_build_object(
    'status', v_status,
    'trial_ends_at', v_trial,
    'subscription_ends_at', v_subscription_ends,
    'subscription_status', v_subscription_status,
    'staff_limit', null,
    'features', jsonb_build_object(
      'inventory', v_pro,
      'audit', v_pro,
      'export', v_pro,
      'unlimited_staff', v_pro
    )
  );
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
    raise exception 'El inventario físico es del plan Pro. Tu acceso actual es %.', v_status;
  elsif p_feature = 'audit' then
    raise exception 'La auditoría es del plan Pro. Tu acceso actual es %.', v_status;
  elsif p_feature = 'unlimited_staff' then
    raise exception 'Los usuarios ilimitados son del plan Pro. Suscribite para continuar.';
  elsif p_feature = 'export' then
    raise exception 'Los exportes son del plan Pro. Tu acceso actual es %.', v_status;
  else
    raise exception 'Esa función es del plan Pro. Tu acceso actual es %.', v_status;
  end if;
end;
$$;

-- Sin tope de 2 usuarios Free: en trial/pro no hay límite; si expired, igual se puede administrar.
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

    if v_staff.role = 'admin' and (v_role = 'cajero' or v_active = false) then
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

comment on function public.business_plan_status(uuid) is
  'trial | pro | expired. plan=free en businesses solo significa no suscripto.';
