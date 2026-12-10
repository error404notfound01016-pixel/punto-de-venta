-- Anulación / devolución de tickets (solo admin).
-- Pegá este archivo en Supabase → SQL Editor → Run.

alter table public.sales
  add column if not exists status text;

update public.sales
set status = 'completed'
where status is null;

alter table public.sales
  alter column status set default 'completed';

alter table public.sales
  alter column status set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'sales_status_check'
  ) then
    alter table public.sales
      add constraint sales_status_check
      check (status in ('completed', 'voided'));
  end if;
end $$;

alter table public.sales
  add column if not exists voided_at timestamptz;

alter table public.sales
  add column if not exists voided_by uuid references public.staff (id);

alter table public.sales
  add column if not exists void_reason text;

create index if not exists sales_status_idx on public.sales (status);

-- Totales de turno: solo tickets vigentes.
create or replace function public.shift_totals(p_shift_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'sales_count', count(*)::integer,
    'sales_total', coalesce(round(sum(s.total), 2), 0),
    'efectivo', coalesce(round(sum(s.total) filter (where s.payment_method = 'efectivo'), 2), 0),
    'debito', coalesce(round(sum(s.total) filter (where s.payment_method = 'debito'), 2), 0),
    'credito', coalesce(round(sum(s.total) filter (where s.payment_method = 'credito'), 2), 0),
    'transferencia', coalesce(round(sum(s.total) filter (where s.payment_method = 'transferencia'), 2), 0)
  )
  from public.sales s
  where s.shift_id = p_shift_id
    and s.status = 'completed';
$$;

create or replace function public.void_sale(p_sale_id uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin uuid;
  v_sale public.sales%rowtype;
  v_reason text;
  v_item record;
begin
  v_admin := public.require_admin();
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
    where id = v_item.product_id;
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
    'voided_by', v_sale.voided_by
  );
end;
$$;

revoke all on function public.void_sale(uuid, text) from public;
grant execute on function public.void_sale(uuid, text) to anon, authenticated;
