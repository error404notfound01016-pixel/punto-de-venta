-- Idempotencia de cobro (client_id) para reintentos offline sin doble ticket.
-- Pegá este archivo en Supabase → SQL Editor → Run.

alter table public.sales
  add column if not exists client_id text;

create unique index if not exists sales_client_id_unique
  on public.sales (client_id)
  where client_id is not null;

create or replace function public.sale_checkout_payload(p_sale public.sales, p_staff_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_items jsonb;
begin
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'product_id', si.product_id,
        'barcode', si.barcode,
        'name', si.name,
        'unit_price', si.unit_price,
        'quantity', si.quantity
      )
      order by si.name
    ),
    '[]'::jsonb
  )
  into v_items
  from public.sale_items si
  where si.sale_id = p_sale.id;

  return jsonb_build_object(
    'id', p_sale.id,
    'number', p_sale.number,
    'created_at', p_sale.created_at,
    'total', p_sale.total,
    'subtotal', p_sale.subtotal,
    'discount_amount', p_sale.discount_amount,
    'discount_percent', p_sale.discount_percent,
    'discount_authorized_by', p_sale.discount_authorized_by,
    'payment_method', p_sale.payment_method,
    'amount_received', p_sale.amount_received,
    'change_amount', p_sale.change_amount,
    'shift_id', p_sale.shift_id,
    'client_id', p_sale.client_id,
    'items', v_items,
    'staff_id', p_staff_id,
    'replayed', true
  );
end;
$$;

drop function if exists public.checkout_sale(jsonb, text, numeric, numeric, numeric, text);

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
  v_staff_id := public.require_staff();

  v_client_id := nullif(trim(coalesce(p_client_id, '')), '');
  if v_client_id is not null then
    if length(v_client_id) < 8 or length(v_client_id) > 80 then
      raise exception 'El identificador de cobro no es válido';
    end if;
    -- Evita carrera entre dos reintentos del mismo client_id.
    perform pg_advisory_xact_lock(hashtext(v_client_id));

    select * into v_sale
    from public.sales
    where client_id = v_client_id;

    if found then
      return public.sale_checkout_payload(v_sale, v_staff_id);
    end if;
  end if;

  v_require_shift := public.cash_shifts_required();

  if v_require_shift then
    select id into v_shift_id
    from public.cash_shifts
    where status = 'open'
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
    where id = (v_item ->> 'product_id')::uuid
    for update;

    if not found then
      raise exception 'Hay un producto del ticket que ya no está en el catálogo';
    end if;

    if v_product.stock < v_quantity then
      raise exception 'No alcanza el stock de %', v_product.name;
    end if;

    update public.products
    set stock = stock - v_quantity
    where id = v_product.id;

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

    if v_discount > v_subtotal then
      v_discount := v_subtotal;
    end if;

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
  if v_total < 0 then
    v_total := 0;
  end if;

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
    total,
    subtotal,
    discount_amount,
    discount_percent,
    discount_authorized_by,
    payment_method,
    amount_received,
    change_amount,
    shift_id,
    client_id
  )
  values (
    v_total,
    v_subtotal,
    v_discount,
    v_discount_percent,
    v_authorized_by,
    p_payment_method,
    p_amount_received,
    v_change,
    v_shift_id,
    v_client_id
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

revoke all on function public.sale_checkout_payload(public.sales, uuid) from public;
revoke all on function public.checkout_sale(jsonb, text, numeric, numeric, numeric, text, text) from public;

grant execute on function public.checkout_sale(jsonb, text, numeric, numeric, numeric, text, text) to anon, authenticated;
