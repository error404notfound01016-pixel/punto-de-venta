-- Permisos configurables del cajero (por negocio, en pos_settings.data.cashierPermissions).
-- Pegá este archivo en Supabase → SQL Editor → Run (después de 013).

create or replace function public.cashier_permission(p_key text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_biz uuid := public.current_business_id();
  v_raw jsonb;
  v_value boolean;
begin
  if v_biz is null then
    return false;
  end if;

  select data -> 'cashierPermissions' into v_raw
  from public.pos_settings
  where business_id = v_biz;

  if v_raw is null or jsonb_typeof(v_raw) <> 'object' then
    -- Defaults alineados con el cliente.
    return case p_key
      when 'caja' then true
      when 'ventas' then true
      when 'anularVentas' then false
      when 'turnos' then true
      when 'reportes' then true
      when 'productosVer' then false
      when 'productosEditar' then false
      when 'stock' then false
      when 'inventario' then false
      when 'config' then false
      else false
    end;
  end if;

  if p_key = 'productosVer' then
    return coalesce((v_raw ->> 'productosVer')::boolean, false)
        or coalesce((v_raw ->> 'productosEditar')::boolean, false);
  end if;

  if p_key = 'ventas' then
    return coalesce((v_raw ->> 'ventas')::boolean, false)
        or coalesce((v_raw ->> 'anularVentas')::boolean, false);
  end if;

  begin
    v_value := (v_raw ->> p_key)::boolean;
  exception
    when others then
      v_value := null;
  end;

  if v_value is null then
    return case p_key
      when 'caja' then true
      when 'ventas' then true
      when 'turnos' then true
      when 'reportes' then true
      else false
    end;
  end if;

  return v_value;
end;
$$;

create or replace function public.staff_allows(p_key text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if public.current_staff_id() is null then
    return false;
  end if;
  if public.current_staff_role() = 'admin' then
    return true;
  end if;
  return public.cashier_permission(p_key);
end;
$$;

create or replace function public.require_staff_allows(p_key text)
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  v_id := public.require_staff();
  if not public.staff_allows(p_key) then
    raise exception 'No tenés permiso para hacer eso';
  end if;
  return v_id;
end;
$$;

-- Guardado de settings: admin todo; cajero con config no toca cashierPermissions.
create or replace function public.save_pos_settings(p_data jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_biz uuid;
  v_existing jsonb;
  v_next jsonb;
  v_perms jsonb;
begin
  perform public.require_staff();
  v_biz := public.require_business();

  if not public.staff_allows('config') then
    raise exception 'No tenés permiso para cambiar la configuración';
  end if;

  if p_data is null or jsonb_typeof(p_data) <> 'object' then
    raise exception 'Configuración inválida';
  end if;

  select data into v_existing
  from public.pos_settings
  where business_id = v_biz;

  if public.current_staff_role() = 'admin' then
    v_next := p_data;
  else
    v_perms := coalesce(v_existing -> 'cashierPermissions', '{}'::jsonb);
    v_next := p_data - 'cashierPermissions';
    v_next := jsonb_set(v_next, '{cashierPermissions}', v_perms, true);
  end if;

  insert into public.pos_settings (business_id, data)
  values (v_biz, v_next)
  on conflict (business_id) do update
  set data = excluded.data, updated_at = now()
  returning data into v_next;

  return v_next;
end;
$$;

-- RLS sales: ver historial
drop policy if exists sales_select on public.sales;
create policy sales_select on public.sales
  for select to anon, authenticated
  using (
    public.current_staff_id() is not null
    and business_id = public.current_business_id()
    and public.staff_allows('ventas')
  );

drop policy if exists sale_items_select on public.sale_items;
create policy sale_items_select on public.sale_items
  for select to anon, authenticated
  using (
    public.current_staff_id() is not null
    and exists (
      select 1 from public.sales s
      where s.id = sale_id
        and s.business_id = public.current_business_id()
        and public.staff_allows('ventas')
    )
  );

-- RLS productos
drop policy if exists products_select on public.products;
drop policy if exists products_write on public.products;

-- Lectura del catálogo: hace falta para cobrar aunque no entre a Productos.
create policy products_select on public.products
  for select to anon, authenticated
  using (
    public.current_staff_id() is not null
    and business_id = public.current_business_id()
  );

create policy products_write on public.products
  for all to anon, authenticated
  using (
    business_id = public.current_business_id()
    and public.staff_allows('productosEditar')
  )
  with check (
    business_id = public.current_business_id()
    and public.staff_allows('productosEditar')
  );

-- void_sale
create or replace function public.void_sale(p_sale_id uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_staff uuid;
  v_biz uuid;
  v_sale public.sales%rowtype;
  v_reason text;
  v_item record;
begin
  v_staff := public.require_staff_allows('anularVentas');
  v_biz := public.require_business();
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
    and business_id = v_biz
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
    where id = v_item.product_id
      and business_id = v_biz;
  end loop;

  update public.sales
  set
    status = 'voided',
    voided_at = now(),
    voided_by = v_staff,
    void_reason = v_reason
  where id = v_sale.id
  returning * into v_sale;

  return jsonb_build_object(
    'id', v_sale.id,
    'number', v_sale.number,
    'status', v_sale.status,
    'voided_at', v_sale.voided_at,
    'void_reason', v_sale.void_reason,
    'voided_by', v_staff
  );
end;
$$;

-- Shifts
create or replace function public.shift_current()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_shift public.cash_shifts;
  v_biz uuid;
begin
  perform public.require_staff_allows('turnos');
  v_biz := public.require_business();

  select * into v_shift
  from public.cash_shifts
  where status = 'open'
    and business_id = v_biz
  order by opened_at desc
  limit 1;

  if v_shift.id is null then
    return null;
  end if;

  return public.shift_payload(v_shift);
end;
$$;

create or replace function public.shift_open(p_opening_cash numeric)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_staff_id uuid;
  v_biz uuid;
  v_shift public.cash_shifts;
begin
  v_staff_id := public.require_staff_allows('turnos');
  v_biz := public.require_business();

  if p_opening_cash is null or p_opening_cash < 0 then
    raise exception 'Ingresá el efectivo inicial (0 o más)';
  end if;

  if exists (
    select 1 from public.cash_shifts
    where status = 'open' and business_id = v_biz
  ) then
    raise exception 'Ya hay una caja abierta';
  end if;

  insert into public.cash_shifts (business_id, opened_by, opening_cash, status)
  values (v_biz, v_staff_id, round(p_opening_cash, 2), 'open')
  returning * into v_shift;

  return public.shift_payload(v_shift);
end;
$$;

create or replace function public.shift_close(p_closing_cash numeric, p_notes text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_staff_id uuid;
  v_biz uuid;
  v_shift public.cash_shifts;
  v_totals jsonb;
  v_expected numeric(12, 2);
  v_difference numeric(12, 2);
  v_notes text;
begin
  v_staff_id := public.require_staff_allows('turnos');
  v_biz := public.require_business();

  if p_closing_cash is null or p_closing_cash < 0 then
    raise exception 'Ingresá el efectivo contado (0 o más)';
  end if;

  select * into v_shift
  from public.cash_shifts
  where status = 'open'
    and business_id = v_biz
  for update;

  if v_shift.id is null then
    raise exception 'No hay una caja abierta';
  end if;

  v_totals := public.shift_totals(v_shift.id);
  v_expected := round(v_shift.opening_cash + coalesce((v_totals ->> 'efectivo')::numeric, 0), 2);
  v_difference := round(p_closing_cash - v_expected, 2);
  v_notes := nullif(trim(coalesce(p_notes, '')), '');

  update public.cash_shifts
  set
    status = 'closed',
    closed_at = now(),
    closed_by = v_staff_id,
    closing_cash = round(p_closing_cash, 2),
    expected_cash = v_expected,
    cash_difference = v_difference,
    notes = v_notes
  where id = v_shift.id
  returning * into v_shift;

  return public.shift_payload(v_shift);
end;
$$;

create or replace function public.shift_list(p_limit integer default 30)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 30), 100));
  v_biz uuid;
begin
  perform public.require_staff_allows('turnos');
  v_biz := public.require_business();

  return coalesce(
    (
      select jsonb_agg(payload order by opened_at desc)
      from (
        select public.shift_payload(cs.*) as payload, cs.opened_at
        from public.cash_shifts cs
        where cs.business_id = v_biz
        order by cs.opened_at desc
        limit v_limit
      ) listed
    ),
    '[]'::jsonb
  );
end;
$$;

-- Stock / inventario: exigir permiso al inicio (reusa cuerpos actuales vía wrapper mínimo)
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
  v_biz uuid;
  v_admin_name text;
  v_product public.products%rowtype;
  v_kind public.stock_movement_kind;
  v_reason text;
  v_before integer;
  v_after integer;
  v_row public.stock_movements%rowtype;
begin
  v_admin := public.require_staff_allows('stock');
  v_biz := public.require_business();

  select name into v_admin_name from public.staff where id = v_admin;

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
  where id = p_product_id and business_id = v_biz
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

  update public.products set stock = v_after where id = v_product.id;

  insert into public.stock_movements (
    business_id, product_id, product_name, product_barcode, kind, quantity,
    stock_before, stock_after, reason, source, created_by
  )
  values (
    v_biz, v_product.id, v_product.name, v_product.barcode, v_kind, p_quantity,
    v_before, v_after, v_reason, 'ajuste', v_admin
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
    'created_by', jsonb_build_object('id', v_admin, 'name', coalesce(v_admin_name, ''))
  );
end;
$$;

create or replace function public.apply_inventory_count(p_counts jsonb, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin uuid;
  v_biz uuid;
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
  v_admin := public.require_staff_allows('inventario');
  v_biz := public.require_business();
  select name into v_admin_name from public.staff where id = v_admin;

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
    where id = (v_item ->> 'product_id')::uuid and business_id = v_biz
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
    if v_after > v_before then v_kind := 'entrada'; else v_kind := 'merma'; end if;

    update public.products set stock = v_after where id = v_product.id;

    insert into public.stock_movements (
      business_id, product_id, product_name, product_barcode, kind, quantity,
      stock_before, stock_after, reason, source, created_by
    )
    values (
      v_biz, v_product.id, v_product.name, v_product.barcode, v_kind, v_delta,
      v_before, v_after, v_reason, 'inventario', v_admin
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
        'created_by', jsonb_build_object('id', v_admin, 'name', coalesce(v_admin_name, ''))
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

-- Checkout exige permiso de caja
create or replace function public.checkout_sale(
  p_items jsonb,
  p_payment_method text,
  p_amount_received numeric default null,
  p_discount_amount numeric default null,
  p_discount_percent numeric default null,
  p_admin_pin text default null,
  p_client_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_staff_id uuid;
  v_biz uuid;
  v_shift_id uuid;
  v_item jsonb;
  v_product public.products%rowtype;
  v_quantity integer;
  v_subtotal numeric(12, 2) := 0;
  v_discount numeric(12, 2) := 0;
  v_discount_percent numeric(5, 2) := null;
  v_total numeric(12, 2) := 0;
  v_change numeric(12, 2);
  v_sale public.sales%rowtype;
  v_items jsonb := '[]'::jsonb;
  v_require_shift boolean;
  v_has_amount boolean;
  v_has_percent boolean;
  v_effective_pct numeric(8, 4) := 0;
  v_max_pct numeric;
  v_pin_above numeric;
  v_authorized_by uuid := null;
  v_client_id text;
begin
  v_staff_id := public.require_staff_allows('caja');
  v_biz := public.require_business();

  v_client_id := nullif(trim(coalesce(p_client_id, '')), '');
  if v_client_id is not null then
    if length(v_client_id) < 8 or length(v_client_id) > 80 then
      raise exception 'El identificador de cobro no es válido';
    end if;
    perform pg_advisory_xact_lock(hashtext(v_biz::text || ':' || v_client_id));

    select * into v_sale
    from public.sales
    where client_id = v_client_id and business_id = v_biz;

    if found then
      return public.sale_checkout_payload(v_sale, v_staff_id);
    end if;
  end if;

  v_require_shift := public.cash_shifts_required();
  if v_require_shift then
    select id into v_shift_id
    from public.cash_shifts
    where status = 'open' and business_id = v_biz
    order by opened_at desc
    limit 1;
    if v_shift_id is null then
      raise exception 'Tenés que abrir la caja antes de cobrar';
    end if;
  else
    v_shift_id := null;
  end if;

  if p_payment_method not in ('efectivo', 'debito', 'credito', 'transferencia') then
    raise exception 'Medio de pago inválido';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'El ticket está vacío';
  end if;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_quantity := (v_item ->> 'quantity')::integer;
    if v_quantity is null or v_quantity <= 0 then
      raise exception 'Cantidad inválida';
    end if;

    select * into v_product
    from public.products
    where id = (v_item ->> 'product_id')::uuid and business_id = v_biz
    for update;

    if not found then
      raise exception 'Hay un producto del ticket que ya no está en el catálogo';
    end if;
    if v_product.stock < v_quantity then
      raise exception 'No alcanza el stock de %', v_product.name;
    end if;

    update public.products set stock = stock - v_quantity where id = v_product.id;
    v_subtotal := v_subtotal + round(v_product.price * v_quantity, 2);
    v_items := v_items || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_product.id,
        'barcode', v_product.barcode,
        'name', v_product.name,
        'unit_price', v_product.price,
        'quantity', v_quantity
      )
    );
  end loop;

  v_subtotal := round(v_subtotal, 2);
  v_has_amount := p_discount_amount is not null and p_discount_amount > 0;
  v_has_percent := p_discount_percent is not null and p_discount_percent > 0;

  if v_has_amount and v_has_percent then
    raise exception 'Usá descuento por porcentaje o por monto, no los dos';
  end if;

  if v_has_amount or v_has_percent then
    if not public.discounts_enabled() then
      raise exception 'Los descuentos están deshabilitados';
    end if;
    if v_has_percent then
      if p_discount_percent > 100 then
        raise exception 'El descuento no puede superar el 100%%';
      end if;
      v_discount_percent := round(p_discount_percent, 2);
      v_discount := round(v_subtotal * v_discount_percent / 100.0, 2);
    else
      v_discount := round(p_discount_amount, 2);
      if v_discount > v_subtotal then
        raise exception 'El descuento no puede ser mayor que el subtotal';
      end if;
      if v_subtotal > 0 then
        v_discount_percent := round((v_discount / v_subtotal) * 100.0, 2);
      else
        v_discount_percent := 0;
      end if;
    end if;
    if v_discount > v_subtotal then v_discount := v_subtotal; end if;
    if v_subtotal > 0 then
      v_effective_pct := round((v_discount / v_subtotal) * 100.0, 4);
    else
      v_effective_pct := 0;
    end if;
    v_max_pct := public.max_discount_percent();
    v_pin_above := public.require_pin_above_percent();
    if v_effective_pct > v_max_pct then
      raise exception 'El descuento supera el máximo permitido (%)%%', v_max_pct;
    end if;
    if v_effective_pct > v_pin_above then
      if public.current_staff_role() = 'admin' then
        v_authorized_by := v_staff_id;
      else
        if p_admin_pin is null or trim(p_admin_pin) = '' then
          raise exception 'Este descuento requiere PIN de administrador';
        end if;
        v_authorized_by := public.verify_admin_pin(p_admin_pin);
      end if;
    end if;
  else
    v_discount := 0;
    v_discount_percent := null;
  end if;

  v_total := round(v_subtotal - v_discount, 2);
  if v_total < 0 then v_total := 0; end if;

  if p_payment_method = 'efectivo' then
    if p_amount_received is null or p_amount_received < v_total then
      raise exception 'El monto recibido no alcanza';
    end if;
    v_change := round(p_amount_received - v_total, 2);
  else
    p_amount_received := null;
    v_change := null;
  end if;

  insert into public.sales (
    business_id, total, subtotal, discount_amount, discount_percent, discount_authorized_by,
    payment_method, amount_received, change_amount, shift_id, client_id
  )
  values (
    v_biz, v_total, v_subtotal, v_discount, v_discount_percent, v_authorized_by,
    p_payment_method, p_amount_received, v_change, v_shift_id, v_client_id
  )
  returning * into v_sale;

  insert into public.sale_items (sale_id, product_id, barcode, name, unit_price, quantity)
  select
    v_sale.id,
    (item ->> 'product_id')::uuid,
    item ->> 'barcode',
    item ->> 'name',
    (item ->> 'unit_price')::numeric,
    (item ->> 'quantity')::integer
  from jsonb_array_elements(v_items) as item;

  return jsonb_build_object(
    'id', v_sale.id,
    'number', v_sale.number,
    'created_at', v_sale.created_at,
    'total', v_sale.total,
    'subtotal', v_sale.subtotal,
    'discount_amount', v_sale.discount_amount,
    'discount_percent', v_sale.discount_percent,
    'discount_authorized_by', v_sale.discount_authorized_by,
    'payment_method', v_sale.payment_method,
    'amount_received', v_sale.amount_received,
    'change_amount', v_sale.change_amount,
    'shift_id', v_sale.shift_id,
    'client_id', v_sale.client_id,
    'items', v_items,
    'staff_id', v_staff_id,
    'replayed', false
  );
end;
$$;

revoke all on function public.cashier_permission(text) from public;
revoke all on function public.staff_allows(text) from public;
revoke all on function public.require_staff_allows(text) from public;
revoke all on function public.save_pos_settings(jsonb) from public;

grant execute on function public.cashier_permission(text) to anon, authenticated;
grant execute on function public.staff_allows(text) to anon, authenticated;
grant execute on function public.require_staff_allows(text) to anon, authenticated;
grant execute on function public.save_pos_settings(jsonb) to anon, authenticated;
grant execute on function public.void_sale(uuid, text) to anon, authenticated;
grant execute on function public.checkout_sale(jsonb, text, numeric, numeric, numeric, text, text) to anon, authenticated;
