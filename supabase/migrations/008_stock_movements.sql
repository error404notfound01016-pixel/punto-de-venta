-- Ajustes de stock con historial (entrada / merma). Solo admin.
-- Pegá este archivo en Supabase → SQL Editor → Run.

do $$
begin
  if not exists (select 1 from pg_type where typname = 'stock_movement_kind') then
    create type public.stock_movement_kind as enum ('entrada', 'merma');
  end if;
end $$;

create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  product_id uuid references public.products (id) on delete set null,
  product_name text not null,
  product_barcode text not null,
  kind public.stock_movement_kind not null,
  quantity integer not null check (quantity > 0),
  stock_before integer not null check (stock_before >= 0),
  stock_after integer not null check (stock_after >= 0),
  reason text,
  created_by uuid not null references public.staff (id),
  created_at timestamptz not null default now()
);

create index if not exists stock_movements_product_created_idx
  on public.stock_movements (product_id, created_at desc);

create index if not exists stock_movements_created_at_idx
  on public.stock_movements (created_at desc);

alter table public.stock_movements enable row level security;

drop policy if exists stock_movements_select on public.stock_movements;
create policy stock_movements_select on public.stock_movements
  for select to anon, authenticated
  using (public.current_staff_id() is not null);

drop policy if exists stock_movements_write on public.stock_movements;
create policy stock_movements_write on public.stock_movements
  for all to anon, authenticated
  using (false)
  with check (false);

grant select on public.stock_movements to anon, authenticated;

create or replace function public.adjust_stock(
  p_product_id uuid,
  p_kind text,
  p_quantity integer,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin uuid;
  v_admin_name text;
  v_product public.products%rowtype;
  v_kind public.stock_movement_kind;
  v_reason text;
  v_before integer;
  v_after integer;
  v_row public.stock_movements%rowtype;
begin
  v_admin := public.require_admin();

  select name into v_admin_name
  from public.staff
  where id = v_admin;

  if p_kind is null or p_kind not in ('entrada', 'merma') then
    raise exception 'El tipo de ajuste tiene que ser entrada o merma';
  end if;
  v_kind := p_kind::public.stock_movement_kind;

  if p_quantity is null or p_quantity <= 0 then
    raise exception 'La cantidad tiene que ser un entero mayor a 0';
  end if;
  if p_quantity > 999999 then
    raise exception 'La cantidad es demasiado grande';
  end if;

  v_reason := nullif(trim(coalesce(p_reason, '')), '');
  if v_kind = 'merma' then
    if v_reason is null or length(v_reason) < 3 then
      raise exception 'Ingresá un motivo de al menos 3 caracteres';
    end if;
  end if;
  if v_reason is not null and length(v_reason) > 200 then
    raise exception 'El motivo es demasiado largo';
  end if;

  select * into v_product
  from public.products
  where id = p_product_id
  for update;

  if v_product.id is null then
    raise exception 'No se encontró el producto';
  end if;

  v_before := v_product.stock;

  if v_kind = 'entrada' then
    v_after := v_before + p_quantity;
  else
    if v_before < p_quantity then
      raise exception 'No alcanza el stock de % (hay %)', v_product.name, v_before;
    end if;
    v_after := v_before - p_quantity;
  end if;

  update public.products
  set stock = v_after
  where id = v_product.id;

  insert into public.stock_movements (
    product_id,
    product_name,
    product_barcode,
    kind,
    quantity,
    stock_before,
    stock_after,
    reason,
    created_by
  )
  values (
    v_product.id,
    v_product.name,
    v_product.barcode,
    v_kind,
    p_quantity,
    v_before,
    v_after,
    v_reason,
    v_admin
  )
  returning * into v_row;

  return jsonb_build_object(
    'id', v_row.id,
    'product_id', v_row.product_id,
    'product_name', v_row.product_name,
    'product_barcode', v_row.product_barcode,
    'kind', v_row.kind,
    'quantity', v_row.quantity,
    'stock_before', v_row.stock_before,
    'stock_after', v_row.stock_after,
    'reason', v_row.reason,
    'created_at', v_row.created_at,
    'created_by', jsonb_build_object(
      'id', v_admin,
      'name', coalesce(v_admin_name, '')
    )
  );
end;
$$;

create or replace function public.list_stock_movements(
  p_product_id uuid default null,
  p_limit integer default 50
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_limit integer;
  v_result jsonb;
begin
  perform public.require_staff();
  v_limit := greatest(1, least(coalesce(p_limit, 50), 200));

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', m.id,
        'product_id', m.product_id,
        'product_name', m.product_name,
        'product_barcode', m.product_barcode,
        'kind', m.kind,
        'quantity', m.quantity,
        'stock_before', m.stock_before,
        'stock_after', m.stock_after,
        'reason', m.reason,
        'created_at', m.created_at,
        'created_by', jsonb_build_object(
          'id', s.id,
          'name', coalesce(s.name, '')
        )
      )
      order by m.created_at desc
    ),
    '[]'::jsonb
  )
  into v_result
  from (
    select *
    from public.stock_movements
    where p_product_id is null or product_id = p_product_id
    order by created_at desc
    limit v_limit
  ) m
  left join public.staff s on s.id = m.created_by;

  return v_result;
end;
$$;

revoke all on function public.adjust_stock(uuid, text, integer, text) from public;
revoke all on function public.list_stock_movements(uuid, integer) from public;
grant execute on function public.adjust_stock(uuid, text, integer, text) to anon, authenticated;
grant execute on function public.list_stock_movements(uuid, integer) to anon, authenticated;
