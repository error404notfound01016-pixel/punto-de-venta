-- Idioma de UI por usuario de staff (es | en). Default: es.
-- Pegá este archivo en Supabase → SQL Editor → Run (después de 024).

alter table public.staff
  add column if not exists ui_language text;

update public.staff
set ui_language = 'es'
where ui_language is null;

alter table public.staff
  alter column ui_language set default 'es',
  alter column ui_language set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'staff_ui_language_check'
  ) then
    alter table public.staff
      add constraint staff_ui_language_check check (ui_language in ('es', 'en'));
  end if;
end;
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
  v_lang text;
begin
  select * into v_business from public.businesses where id = p_staff.business_id;
  v_lang := coalesce(nullif(trim(p_staff.ui_language), ''), 'es');
  if v_lang not in ('es', 'en') then
    v_lang := 'es';
  end if;

  return jsonb_build_object(
    'token', p_token,
    'expires_at', p_expires,
    'staff', jsonb_build_object(
      'id', p_staff.id,
      'name', p_staff.name,
      'role', p_staff.role,
      'ui_language', v_lang
    ),
    'business', case
      when v_business.id is null then null
      else public.business_payload(v_business)
    end,
    'entitlements', public.build_business_entitlements(p_staff.business_id)
  );
end;
$$;

create or replace function public.update_own_ui_language(p_language text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_staff_id uuid;
  v_lang text;
begin
  v_staff_id := public.require_staff();
  v_lang := lower(trim(coalesce(p_language, '')));
  if v_lang not in ('es', 'en') then
    raise exception 'Idioma inválido';
  end if;

  update public.staff
  set
    ui_language = v_lang,
    updated_at = now()
  where id = v_staff_id and active;

  if not found then
    raise exception 'Usuario no encontrado';
  end if;

  return v_lang;
end;
$$;

revoke all on function public.update_own_ui_language(text) from public;
grant execute on function public.update_own_ui_language(text) to anon, authenticated;
