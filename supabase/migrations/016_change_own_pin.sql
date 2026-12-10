-- Cualquier usuario logueado puede cambiar su propio PIN (pide el actual).
-- Pegá este archivo en Supabase → SQL Editor → Run (después de 015).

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
    raise exception 'El PIN nuevo tiene que ser distinto al actual';
  end if;

  select * into v_staff
  from public.staff
  where id = v_staff_id and active
  for update;

  if v_staff.id is null then
    raise exception 'Usuario no encontrado';
  end if;

  if v_staff.pin_hash is distinct from extensions.crypt(p_current_pin, v_staff.pin_hash) then
    raise exception 'PIN actual incorrecto';
  end if;

  update public.staff
  set
    pin_hash = public.hash_staff_pin(p_new_pin),
    updated_at = now()
  where id = v_staff.id;

  -- Cierra otras sesiones; deja la actual.
  if v_token is not null then
    delete from public.staff_sessions
    where staff_id = v_staff.id
      and token is distinct from v_token;
  else
    delete from public.staff_sessions where staff_id = v_staff.id;
  end if;
end;
$$;

revoke all on function public.change_own_pin(text, text) from public;
grant execute on function public.change_own_pin(text, text) to anon, authenticated;
