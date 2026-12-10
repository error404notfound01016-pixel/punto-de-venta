-- Email de recuperación editable desde Configuración (admin).
-- Pegá este archivo en Supabase → SQL Editor → Run (después de 014).

create or replace function public.get_business_recovery_email()
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_biz uuid;
  v_email text;
begin
  perform public.require_admin();
  v_biz := public.require_business();

  select email into v_email
  from public.businesses
  where id = v_biz;

  return v_email;
end;
$$;

create or replace function public.update_business_recovery_email(p_email text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_biz uuid;
  v_email text;
begin
  perform public.require_admin();
  v_biz := public.require_business();

  v_email := public.normalize_email(p_email);

  update public.businesses
  set email = v_email
  where id = v_biz;

  -- Mismo email en admins activos del negocio (recuperación de PIN).
  update public.staff
  set
    email = v_email,
    updated_at = now()
  where business_id = v_biz
    and role = 'admin'
    and active;

  return v_email;
end;
$$;

revoke all on function public.get_business_recovery_email() from public;
revoke all on function public.update_business_recovery_email(text) from public;

grant execute on function public.get_business_recovery_email() to anon, authenticated;
grant execute on function public.update_business_recovery_email(text) to anon, authenticated;
