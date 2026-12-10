-- Inventario físico: aplica conteos y registra movimientos con source = inventario.
-- Pegá este archivo en Supabase → SQL Editor → Run.

alter table public.stock_movements
  add column if not exists source text;

update public.stock_movements
set source = 'ajuste'
where source is null;

alter table public.stock_movements
  alter column source set default 'ajuste';

alter table public.stock_movements
  alter column source set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'stock_movements_source_check'
  ) then
    alter table public.stock_movements
      add constraint stock_movements_source_check
      check (source in ('ajuste', 'inventario'));
  end if;
end $$;

create index if not exists stock_movements_source_created_idx
  on public.stock_movements (source, created_at desc);

-- Ajustes manuales: marcan source = ajuste.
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
    source,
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
    'ajuste',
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
    'source', v_row.source,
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
        'source', coalesce(m.source, 'ajuste'),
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

-- p_counts: [{ "product_id": "uuid", "counted": 12 }, ...]
create or replace function public.apply_inventory_count(
  p_counts jsonb,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin uuid;
  v_admin_name text;
  v_reason text;
  v_item jsonb;
  v_product public.products%rowtype;
  v_counted integer;
  v_before integer;
  v_after integer;
  v_delta integer;
  v_kind public.stock_movement_kind;
  v_row public.stock_movements%rowtype;
  v_movements jsonb := '[]'::jsonb;
  v_counted_n integer := 0;
  v_adjusted_n integer := 0;
  v_unchanged_n integer := 0;
begin
  v_admin := public.require_admin();

  select name into v_admin_name
  from public.staff
  where id = v_admin;

  v_reason := trim(coalesce(p_reason, ''));
  if length(v_reason) < 3 then
    raise exception 'Ingresá un motivo de al menos 3 caracteres';
  end if;
  if length(v_reason) > 200 then
    raise exception 'El motivo es demasiado largo';
  end if;

  if p_counts is null or jsonb_typeof(p_counts) <> 'array' or jsonb_array_length(p_counts) = 0 then
    raise exception 'No hay productos contados para aplicar';
  end if;

  for v_item in select * from jsonb_array_elements(p_counts)
  loop
    v_counted_n := v_counted_n + 1;
    v_counted := (v_item ->> 'counted')::integer;

    if v_counted is null or v_counted < 0 then
      raise exception 'El conteo tiene que ser un entero de 0 para arriba';
    end if;
    if v_counted > 999999 then
      raise exception 'El conteo es demasiado grande';
    end if;

    select * into v_product
    from public.products
    where id = (v_item ->> 'product_id')::uuid
    for update;

    if not found then
      raise exception 'Hay un producto del conteo que ya no está en el catálogo';
    end if;

    v_before := v_product.stock;
    v_after := v_counted;

    if v_after = v_before then
      v_unchanged_n := v_unchanged_n + 1;
      continue;
    end if;

    v_delta := abs(v_after - v_before);
    if v_after > v_before then
      v_kind := 'entrada';
    else
      v_kind := 'merma';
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
      source,
      created_by
    )
    values (
      v_product.id,
      v_product.name,
      v_product.barcode,
      v_kind,
      v_delta,
      v_before,
      v_after,
      v_reason,
      'inventario',
      v_admin
    )
    returning * into v_row;

    v_adjusted_n := v_adjusted_n + 1;
    v_movements := v_movements || jsonb_build_array(
      jsonb_build_object(
        'id', v_row.id,
        'product_id', v_row.product_id,
        'product_name', v_row.product_name,
        'product_barcode', v_row.product_barcode,
        'kind', v_row.kind,
        'quantity', v_row.quantity,
        'stock_before', v_row.stock_before,
        'stock_after', v_row.stock_after,
        'reason', v_row.reason,
        'source', v_row.source,
        'created_at', v_row.created_at,
        'created_by', jsonb_build_object(
          'id', v_admin,
          'name', coalesce(v_admin_name, '')
        )
      )
    );
  end loop;

  return jsonb_build_object(
    'counted', v_counted_n,
    'adjusted', v_adjusted_n,
    'unchanged', v_unchanged_n,
    'reason', v_reason,
    'movements', v_movements
  );
end;
$$;

revoke all on function public.adjust_stock(uuid, text, integer, text) from public;
revoke all on function public.list_stock_movements(uuid, integer) from public;
revoke all on function public.apply_inventory_count(jsonb, text) from public;

grant execute on function public.adjust_stock(uuid, text, integer, text) to anon, authenticated;
grant execute on function public.list_stock_movements(uuid, integer) to anon, authenticated;
grant execute on function public.apply_inventory_count(jsonb, text) to anon, authenticated;
