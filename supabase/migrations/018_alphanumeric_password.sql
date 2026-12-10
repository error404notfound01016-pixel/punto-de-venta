-- Contraseña alfanumérica (4–32, sin espacios). Pegá en SQL Editor después de 017.

create or replace function public.validate_staff_pin(p_pin text)
returns void
language plpgsql
immutable
as $$
begin
  if p_pin is null
    or char_length(p_pin) < 4
    or char_length(p_pin) > 32
    or p_pin ~ '\s'
  then
    raise exception 'La contraseña tiene que tener entre 4 y 32 caracteres, sin espacios';
  end if;
end;
$$;

-- Reset por email: clave temporal alfanumérica de 8 caracteres.
create or replace function public.prepare_staff_pin_reset(
  p_business_code text,
  p_staff_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text;
  v_business public.businesses;
  v_staff public.staff;
  v_email text;
  v_pin text;
  v_alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  v_i integer;
begin
  v_code := public.normalize_business_code(p_business_code);
  if v_code is null or length(v_code) < 3 then
    raise exception 'Código de negocio inválido';
  end if;

  if p_staff_id is null then
    raise exception 'Usuario no encontrado';
  end if;

  select * into v_business
  from public.businesses
  where code = v_code;

  if v_business.id is null then
    raise exception 'No encontramos un negocio con ese código';
  end if;

  select * into v_staff
  from public.staff
  where id = p_staff_id
    and business_id = v_business.id
    and active;

  if v_staff.id is null then
    raise exception 'Usuario no encontrado';
  end if;

  if v_staff.role is distinct from 'admin' then
    raise exception 'Solo se puede recuperar la contraseña de un administrador';
  end if;

  v_email := coalesce(nullif(trim(v_staff.email), ''), nullif(trim(v_business.email), ''));
  if v_email is null or v_email = '' then
    raise exception 'Este negocio no tiene email de recuperación';
  end if;
  v_email := lower(v_email);

  if v_staff.pin_reset_at is not null and v_staff.pin_reset_at > now() - interval '2 minutes' then
    raise exception 'Ya pediste una contraseña hace poco. Esperá un momento e intentá de nuevo';
  end if;

  v_pin := '';
  for v_i in 1..8 loop
    v_pin := v_pin || substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::integer, 1);
  end loop;

  update public.staff
  set
    pin_hash = public.hash_staff_pin(v_pin),
    pin_reset_at = now(),
    email = coalesce(email, v_email),
    updated_at = now()
  where id = v_staff.id;

  update public.businesses
  set email = coalesce(email, v_email)
  where id = v_business.id;

  delete from public.staff_sessions where staff_id = v_staff.id;

  perform public.log_audit_event_for(
    v_business.id,
    v_staff.id,
    v_staff.name,
    'pin_reset',
    'Reset de contraseña por email',
    jsonb_build_object(
      'staff_id', v_staff.id,
      'email', v_email
    )
  );

  return jsonb_build_object(
    'email', v_email,
    'business_name', v_business.name,
    'business_code', v_business.code,
    'staff_name', v_staff.name,
    'pin', v_pin
  );
end;
$$;

-- change_own_pin: mensajes y auditoría con “contraseña”
create or replace function public.change_own_pin(p_current_pin text, p_new_pin text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_staff_id uuid;
  v_staff public.staff;
  v_token uuid := public.staff_session_token();
begin
  v_staff_id := public.require_staff();
  perform public.validate_staff_pin(p_current_pin);
  perform public.validate_staff_pin(p_new_pin);

  if p_current_pin = p_new_pin then
    raise exception 'La contraseña nueva tiene que ser distinta a la actual';
  end if;

  select * into v_staff
  from public.staff
  where id = v_staff_id and active
  for update;

  if v_staff.id is null then
    raise exception 'Usuario no encontrado';
  end if;

  if v_staff.pin_hash is distinct from extensions.crypt(p_current_pin, v_staff.pin_hash) then
    raise exception 'Contraseña actual incorrecta';
  end if;

  update public.staff
  set
    pin_hash = public.hash_staff_pin(p_new_pin),
    updated_at = now()
  where id = v_staff.id;

  if v_token is not null then
    delete from public.staff_sessions
    where staff_id = v_staff.id
      and token is distinct from v_token;
  else
    delete from public.staff_sessions where staff_id = v_staff.id;
  end if;

  perform public.log_audit_event(
    'pin_change',
    'Cambió su contraseña',
    jsonb_build_object('staff_id', v_staff.id)
  );
end;
$$;

revoke all on function public.prepare_staff_pin_reset(text, uuid) from public;
revoke all on function public.prepare_staff_pin_reset(text, uuid) from anon, authenticated;
grant execute on function public.prepare_staff_pin_reset(text, uuid) to service_role;

revoke all on function public.change_own_pin(text, text) from public;
grant execute on function public.change_own_pin(text, text) to anon, authenticated;
