-- Turnos de caja: apertura, cobros del turno y cierre con diferencia.
-- Pegá este archivo en Supabase → SQL Editor → Run.

alter table public.sales
  add column if not exists shift_id uuid;

create table if not exists public.cash_shifts (
  id uuid primary key default gen_random_uuid(),
  opened_by uuid not null references public.staff (id),
  closed_by uuid references public.staff (id),
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  opening_cash numeric(12, 2) not null check (opening_cash >= 0),
  closing_cash numeric(12, 2) check (closing_cash is null or closing_cash >= 0),
  expected_cash numeric(12, 2),
  cash_difference numeric(12, 2),
  notes text,
  status text not null default 'open' check (status in ('open', 'closed')),
  constraint cash_shifts_closed_fields check (
    (status = 'open' and closed_at is null and closing_cash is null and closed_by is null)
    or
    (status = 'closed' and closed_at is not null and closing_cash is not null and closed_by is not null
      and expected_cash is not null and cash_difference is not null)
  )
);

create unique index if not exists cash_shifts_one_open_idx
  on public.cash_shifts (status)
  where status = 'open';

create index if not exists cash_shifts_opened_at_idx on public.cash_shifts (opened_at desc);
create index if not exists sales_shift_id_idx on public.sales (shift_id);

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'sales_shift_id_fkey'
  ) then
    alter table public.sales
      add constraint sales_shift_id_fkey
      foreign key (shift_id) references public.cash_shifts (id);
  end if;
end $$;

alter table public.cash_shifts enable row level security;

drop policy if exists cash_shifts_select on public.cash_shifts;
create policy cash_shifts_select on public.cash_shifts
  for select to anon, authenticated
  using (public.current_staff_id() is not null);

drop policy if exists cash_shifts_write on public.cash_shifts;
create policy cash_shifts_write on public.cash_shifts
  for all to anon, authenticated
  using (false)
  with check (false);

grant select on public.cash_shifts to anon, authenticated;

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
  where s.shift_id = p_shift_id;
$$;

create or replace function public.shift_payload(p_shift public.cash_shifts)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_totals jsonb;
  v_opened_name text;
  v_closed_name text;
  v_expected numeric(12, 2);
begin
  v_totals := public.shift_totals(p_shift.id);
  select name into v_opened_name from public.staff where id = p_shift.opened_by;
  select name into v_closed_name from public.staff where id = p_shift.closed_by;

  if p_shift.status = 'open' then
    v_expected := round(p_shift.opening_cash + coalesce((v_totals ->> 'efectivo')::numeric, 0), 2);
  else
    v_expected := p_shift.expected_cash;
  end if;

  return jsonb_build_object(
    'id', p_shift.id,
    'status', p_shift.status,
    'opened_at', p_shift.opened_at,
    'closed_at', p_shift.closed_at,
    'opening_cash', p_shift.opening_cash,
    'closing_cash', p_shift.closing_cash,
    'expected_cash', v_expected,
    'cash_difference', p_shift.cash_difference,
    'notes', p_shift.notes,
    'opened_by', jsonb_build_object('id', p_shift.opened_by, 'name', coalesce(v_opened_name, '')),
    'closed_by', case
      when p_shift.closed_by is null then null
      else jsonb_build_object('id', p_shift.closed_by, 'name', coalesce(v_closed_name, ''))
    end,
    'totals', v_totals
  );
end;
$$;

create or replace function public.shift_current()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_shift public.cash_shifts;
begin
  perform public.require_staff();

  select * into v_shift
  from public.cash_shifts
  where status = 'open'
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
  v_shift public.cash_shifts;
begin
  v_staff_id := public.require_staff();

  if p_opening_cash is null or p_opening_cash < 0 then
    raise exception 'Ingresá el efectivo inicial (0 o más)';
  end if;

  if exists (select 1 from public.cash_shifts where status = 'open') then
    raise exception 'Ya hay una caja abierta';
  end if;

  insert into public.cash_shifts (opened_by, opening_cash, status)
  values (v_staff_id, round(p_opening_cash, 2), 'open')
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
  v_shift public.cash_shifts;
  v_totals jsonb;
  v_expected numeric(12, 2);
  v_difference numeric(12, 2);
  v_notes text;
begin
  v_staff_id := public.require_staff();

  if p_closing_cash is null or p_closing_cash < 0 then
    raise exception 'Ingresá el efectivo contado (0 o más)';
  end if;

  select * into v_shift
  from public.cash_shifts
  where status = 'open'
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
begin
  perform public.require_staff();

  return coalesce(
    (
      select jsonb_agg(payload order by opened_at desc)
      from (
        select public.shift_payload(cs.*) as payload, cs.opened_at
        from public.cash_shifts cs
        order by cs.opened_at desc
        limit v_limit
      ) listed
    ),
    '[]'::jsonb
  );
end;
$$;

-- Cobro exige caja abierta y guarda shift_id.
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
begin
  v_staff_id := public.require_staff();

  select id into v_shift_id
  from public.cash_shifts
  where status = 'open'
  order by opened_at desc
  limit 1;

  if v_shift_id is null then
    raise exception 'Tenés que abrir la caja antes de cobrar';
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

revoke all on function public.shift_current() from public;
revoke all on function public.shift_open(numeric) from public;
revoke all on function public.shift_close(numeric, text) from public;
revoke all on function public.shift_list(integer) from public;
revoke all on function public.checkout_sale(jsonb, text, numeric) from public;

grant execute on function public.shift_current() to anon, authenticated;
grant execute on function public.shift_open(numeric) to anon, authenticated;
grant execute on function public.shift_close(numeric, text) to anon, authenticated;
grant execute on function public.shift_list(integer) to anon, authenticated;
grant execute on function public.checkout_sale(jsonb, text, numeric) to anon, authenticated;
