-- Parche: pgcrypto vive en schema extensions (Supabase).
-- Si ya corriste 004_staff_auth.sql y falla gen_salt, ejecutá solo este archivo.

create extension if not exists "pgcrypto" with schema extensions;

create or replace function public.hash_staff_pin(p_pin text)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  perform public.validate_staff_pin(p_pin);
  return extensions.crypt(p_pin, extensions.gen_salt('bf'));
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

  return jsonb_build_object(
    'token', v_token,
    'expires_at', v_expires,
    'staff', jsonb_build_object(
      'id', v_staff.id,
      'name', v_staff.name,
      'role', v_staff.role
    )
  );
end;
$$;
