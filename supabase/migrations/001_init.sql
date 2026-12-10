-- Punto de venta: productos, ventas e ítems.
-- Pegá este archivo en Supabase → SQL Editor → Run.

create extension if not exists "pgcrypto";

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  barcode text not null,
  name text not null,
  category text not null default 'General',
  price numeric(12, 2) not null check (price >= 0),
  stock integer not null default 0 check (stock >= 0),
  low_stock_threshold integer not null default 5 check (low_stock_threshold >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint products_barcode_unique unique (barcode),
  constraint products_barcode_not_blank check (length(trim(barcode)) > 0),
  constraint products_name_not_blank check (length(trim(name)) > 0)
);

create table if not exists public.sales (
  id uuid primary key default gen_random_uuid(),
  number bigserial,
  created_at timestamptz not null default now(),
  total numeric(12, 2) not null check (total >= 0),
  payment_method text not null
    check (payment_method in ('efectivo', 'debito', 'credito', 'transferencia')),
  amount_received numeric(12, 2),
  change_amount numeric(12, 2),
  constraint sales_number_unique unique (number)
);

create table if not exists public.sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales (id) on delete cascade,
  product_id uuid references public.products (id) on delete set null,
  barcode text not null,
  name text not null,
  unit_price numeric(12, 2) not null check (unit_price >= 0),
  quantity integer not null check (quantity > 0)
);

create index if not exists sale_items_sale_id_idx on public.sale_items (sale_id);
create index if not exists products_barcode_idx on public.products (barcode);
create index if not exists sales_created_at_idx on public.sales (created_at desc);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists products_set_updated_at on public.products;
create trigger products_set_updated_at
before update on public.products
for each row
execute function public.set_updated_at();

-- Cobro atómico: valida stock, descuenta e inserta ticket + ítems.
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
  v_item jsonb;
  v_product public.products%rowtype;
  v_quantity integer;
  v_total numeric(12, 2) := 0;
  v_change numeric(12, 2);
  v_sale public.sales%rowtype;
  v_items jsonb := '[]'::jsonb;
begin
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

  insert into public.sales (total, payment_method, amount_received, change_amount)
  values (v_total, p_payment_method, p_amount_received, v_change)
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
    'items', v_items
  );
end;
$$;

revoke all on function public.checkout_sale(jsonb, text, numeric) from public;
grant execute on function public.checkout_sale(jsonb, text, numeric) to anon, authenticated;

-- Políticas abiertas para el MVP de una sola caja.
-- Después conviene autenticación por usuario/local.
alter table public.products enable row level security;
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;

drop policy if exists products_all on public.products;
create policy products_all on public.products
  for all to anon, authenticated
  using (true)
  with check (true);

drop policy if exists sales_all on public.sales;
create policy sales_all on public.sales
  for all to anon, authenticated
  using (true)
  with check (true);

drop policy if exists sale_items_all on public.sale_items;
create policy sale_items_all on public.sale_items
  for all to anon, authenticated
  using (true)
  with check (true);

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.products to anon, authenticated;
grant select, insert, update, delete on public.sales to anon, authenticated;
grant select, insert, update, delete on public.sale_items to anon, authenticated;
grant usage, select on all sequences in schema public to anon, authenticated;
