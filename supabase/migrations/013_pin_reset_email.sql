-- Email de recuperación del admin + reset de PIN (Resend vía Edge Function).
-- Pegá este archivo en Supabase → SQL Editor → Run (después de 012).

alter table public.businesses
  add column if not exists email text;

alter table public.staff
  add column if not exists email text;

alter table public.staff
  add column if not exists pin_reset_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'businesses_email_format'
  ) then
    alter table public.businesses
      add constraint businesses_email_format
      check (
        email is null
        or email ~* '^[A-Z0-9._%+\-]+@[A-Z0-9.\-]+\.[A-Z]{2,}$'
      );
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'staff_email_format'
  ) then
    alter table public.staff
      add constraint staff_email_format
      check (
        email is null
        or email ~* '^[A-Z0-9._%+\-]+@[A-Z0-9.\-]+\.[A-Z]{2,}$'
      );
  end if;
end $$;

create or replace function public.normalize_email(p_email text)
returns text
language plpgsql
immutable
as $$
declare
  v_email text;
begin
  v_email := lower(trim(coalesce(p_email, '')));
  if v_email = '' then
    return null;
  end if;
  if v_email !~ '^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$' then
    raise exception 'Ingresá un email válido';
  end if;
  if length(v_email) > 160 then
    raise exception 'El email es demasiado largo';
  end if;
  return v_email;
end;
$$;

-- Firma nueva: email opcional del admin (= email del negocio).
drop function if exists public.create_business(text, text, text, text);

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

  insert into public.businesses (code, name, email)
  values (v_code, v_biz_name, v_email)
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

-- Solo service_role (Edge Function). Genera PIN nuevo y lo devuelve en claro una vez.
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
  v_digits text := '0123456789';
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
    raise exception 'Solo se puede recuperar el PIN de un administrador';
  end if;

  v_email := coalesce(nullif(trim(v_staff.email), ''), nullif(trim(v_business.email), ''));
  if v_email is null or v_email = '' then
    raise exception 'Este negocio no tiene email de recuperación';
  end if;
  v_email := lower(v_email);

  if v_staff.pin_reset_at is not null and v_staff.pin_reset_at > now() - interval '2 minutes' then
    raise exception 'Ya pediste un PIN hace poco. Esperá un momento e intentá de nuevo';
  end if;

  v_pin := '';
  for v_i in 1..6 loop
    v_pin := v_pin || substr(v_digits, 1 + floor(random() * 10)::integer, 1);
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

  return jsonb_build_object(
    'email', v_email,
    'business_name', v_business.name,
    'business_code', v_business.code,
    'staff_name', v_staff.name,
    'pin', v_pin
  );
end;
$$;

revoke all on function public.normalize_email(text) from public;
revoke all on function public.create_business(text, text, text, text, text) from public;
revoke all on function public.prepare_staff_pin_reset(text, uuid) from public;

grant execute on function public.normalize_email(text) to anon, authenticated;
grant execute on function public.create_business(text, text, text, text, text) to anon, authenticated;

-- Solo la Edge Function con service role puede preparar el reset (incluye el PIN en claro).
revoke all on function public.prepare_staff_pin_reset(text, uuid) from anon, authenticated;
grant execute on function public.prepare_staff_pin_reset(text, uuid) to service_role;
