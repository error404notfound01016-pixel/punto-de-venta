-- Respeta pos_settings.cashShiftsEnabled al cobrar.
-- Pegá este archivo en Supabase → SQL Editor → Run.

create or replace function public.cash_shifts_required()
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_enabled boolean;
begin
  select coalesce((data ->> 'cashShiftsEnabled')::boolean, true)
  into v_enabled
  from public.pos_settings
  where id = 'main';

  return coalesce(v_enabled, true);
end;
$$;

create or replace function public.checkout_sale(
  p_items jsonb,
  p_payment_method text,
  p_amount_received numeric default null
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
  v_total numeric(12, 2) := 0;
  v_change numeric(12, 2);
  v_sale public.sales%rowtype;
  v_items jsonb := '[]'::jsonb;
  v_require_shift boolean;
begin
  v_staff_id := public.require_staff();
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

    v_total := v_total + round(v_product.price * v_quantity, 2);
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

  v_total := round(v_total, 2);

  if p_payment_method = 'efectivo' then
    if p_amount_received is null or p_amount_received < v_total then
      raise exception 'El monto recibido no alcanza';
    end if;
    v_change := round(p_amount_received - v_total, 2);
  else
    p_amount_received := null;
    v_change := null;
  end if;

  insert into public.sales (total, payment_method, amount_received, change_amount, shift_id)
  values (v_total, p_payment_method, p_amount_received, v_change, v_shift_id)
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
    'payment_method', v_sale.payment_method,
    'amount_received', v_sale.amount_received,
    'change_amount', v_sale.change_amount,
    'shift_id', v_sale.shift_id,
    'items', v_items,
    'staff_id', v_staff_id
  );
end;
$$;

revoke all on function public.cash_shifts_required() from public;
grant execute on function public.cash_shifts_required() to anon, authenticated;
grant execute on function public.checkout_sale(jsonb, text, numeric) to anon, authenticated;

-- Asegura la clave en la config existente (no pisa otros valores).
update public.pos_settings
set data = jsonb_set(data, '{cashShiftsEnabled}', 'true'::jsonb, true)
where id = 'main'
  and not (data ? 'cashShiftsEnabled');
