-- Bloquea ventas nuevas si el Pro ya venció (aunque saquen el modal en el cliente).
-- Pegá este archivo en Supabase → SQL Editor → Run (después de 021).

create or replace function public.business_subscription_expired(p_business_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_status text;
  v_ends timestamptz;
begin
  if p_business_id is null then
    return false;
  end if;

  v_status := public.business_plan_status(p_business_id);
  if v_status <> 'pro' then
    return false;
  end if;

  select subscription_ends_at
  into v_ends
  from public.businesses
  where id = p_business_id;

  if v_ends is null then
    return false;
  end if;

  -- Misma idea que el cliente: vencido si la fecha de fin es anterior a hoy (UTC).
  return (v_ends at time zone 'utc')::date < (now() at time zone 'utc')::date;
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
    raise exception 'Tu suscripción Pro venció. Renová para seguir cobrando.';
  end if;
  return new;
end;
$$;

drop trigger if exists sales_require_active_subscription on public.sales;
create trigger sales_require_active_subscription
  before insert on public.sales
  for each row
  execute function public.enforce_active_subscription_on_sale();

revoke all on function public.business_subscription_expired(uuid) from public;
revoke all on function public.enforce_active_subscription_on_sale() from public;

grant execute on function public.business_subscription_expired(uuid) to anon, authenticated;
