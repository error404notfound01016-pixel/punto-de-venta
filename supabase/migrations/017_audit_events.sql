-- Auditoría simple: anular venta, stock, inventario, cambio/reset de PIN.
-- Pegá este archivo en Supabase → SQL Editor → Run (después de 016).

create table if not exists public.audit_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  staff_id uuid references public.staff (id) on delete set null,
  staff_name text not null default '',
  action text not null,
  summary text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint audit_events_action_check check (
    action in ('void_sale', 'stock_adjust', 'inventory_apply', 'pin_change', 'pin_reset')
  )
);

create index if not exists audit_events_business_created_idx
  on public.audit_events (business_id, created_at desc);

alter table public.audit_events enable row level security;

grant select on table public.audit_events to anon, authenticated;

drop policy if exists audit_events_select on public.audit_events;
create policy audit_events_select on public.audit_events
  for select
  using (
    public.current_staff_id() is not null
    and business_id = public.current_business_id()
    and public.current_staff_role() = 'admin'
  );

-- Solo vía security definer (sin policies de insert/update/delete).

create or replace function public.log_audit_event(
  p_action text,
  p_summary text,
  p_details jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_staff_id uuid;
  v_biz uuid;
  v_name text;
begin
  if p_action is null or p_action not in (
    'void_sale', 'stock_adjust', 'inventory_apply', 'pin_change', 'pin_reset'
  ) then
    raise exception 'Acción de auditoría inválida';
  end if;

  v_staff_id := public.current_staff_id();
  v_biz := public.current_business_id();
  if v_biz is null then
    raise exception 'Tenés que iniciar sesión';
  end if;

  if v_staff_id is not null then
    select name into v_name from public.staff where id = v_staff_id;
  end if;

  insert into public.audit_events (
    business_id, staff_id, staff_name, action, summary, details
  )
  values (
    v_biz,
    v_staff_id,
    coalesce(v_name, ''),
    p_action,
    coalesce(nullif(trim(p_summary), ''), p_action),
    coalesce(p_details, '{}'::jsonb)
  );
end;
$$;

-- Variante sin sesión (p. ej. reset de PIN por email desde service_role).
create or replace function public.log_audit_event_for(
  p_business_id uuid,
  p_staff_id uuid,
  p_staff_name text,
  p_action text,
  p_summary text,
  p_details jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_business_id is null then
    raise exception 'Negocio requerido para auditoría';
  end if;
  if p_action is null or p_action not in (
    'void_sale', 'stock_adjust', 'inventory_apply', 'pin_change', 'pin_reset'
  ) then
    raise exception 'Acción de auditoría inválida';
  end if;

  insert into public.audit_events (
    business_id, staff_id, staff_name, action, summary, details
  )
  values (
    p_business_id,
    p_staff_id,
    coalesce(nullif(trim(p_staff_name), ''), ''),
    p_action,
    coalesce(nullif(trim(p_summary), ''), p_action),
    coalesce(p_details, '{}'::jsonb)
  );
end;
$$;

create or replace function public.list_audit_events(p_limit integer default 100)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_biz uuid;
  v_limit integer;
begin
  perform public.require_admin();
  v_biz := public.require_business();
  v_limit := greatest(1, least(coalesce(p_limit, 100), 500));

  return coalesce(
    (
      select jsonb_agg(to_jsonb(t) order by t.created_at desc)
      from (
        select
          e.id,
          e.staff_id,
          e.staff_name,
          e.action,
          e.summary,
          e.details,
          e.created_at
        from public.audit_events e
        where e.business_id = v_biz
        order by e.created_at desc
        limit v_limit
      ) t
    ),
    '[]'::jsonb
  );
end;
$$;

-- void_sale: log al final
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

  perform public.log_audit_event(
    'void_sale',
    format('Anuló venta #%s', v_sale.number),
    jsonb_build_object(
      'sale_id', v_sale.id,
      'sale_number', v_sale.number,
      'reason', v_reason,
      'total', v_sale.total
    )
  );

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

-- adjust_stock: log al final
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

  perform public.log_audit_event(
    'stock_adjust',
    format(
      'Ajuste de stock · %s · %s %s',
      v_product.name,
      case when v_kind = 'entrada' then '+' else '-' end,
      p_quantity
    ),
    jsonb_build_object(
      'product_id', v_product.id,
      'product_name', v_product.name,
      'product_barcode', v_product.barcode,
      'kind', v_kind,
      'quantity', p_quantity,
      'stock_before', v_before,
      'stock_after', v_after,
      'reason', v_reason,
      'movement_id', v_row.id
    )
  );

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

-- apply_inventory_count: un evento con conteo/ajustados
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

  perform public.log_audit_event(
    'inventory_apply',
    format(
      'Inventario · %s contados · %s ajustados',
      v_counted_n,
      v_adjusted_n
    ),
    jsonb_build_object(
      'counted', v_counted_n,
      'adjusted', v_adjusted_n,
      'unchanged', v_unchanged_n,
      'reason', v_reason
    )
  );

  return jsonb_build_object(
    'counted', v_counted_n,
    'adjusted', v_adjusted_n,
    'unchanged', v_unchanged_n,
    'reason', v_reason,
    'movements', v_movements
  );
end;
$$;

-- change_own_pin: log al final
create or replace function public.change_own_pin(p_current_pin text, p_new_pin text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_staff_id uuid;
  v_staff public.staff;
  v_token uuid := public.staff_session_token();
begin
  v_staff_id := public.require_staff();
  perform public.validate_staff_pin(p_current_pin);
  perform public.validate_staff_pin(p_new_pin);

  if p_current_pin = p_new_pin then
    raise exception 'El PIN nuevo tiene que ser distinto al actual';
  end if;

  select * into v_staff
  from public.staff
  where id = v_staff_id and active
  for update;

  if v_staff.id is null then
    raise exception 'Usuario no encontrado';
  end if;

  if v_staff.pin_hash is distinct from extensions.crypt(p_current_pin, v_staff.pin_hash) then
    raise exception 'PIN actual incorrecto';
  end if;

  update public.staff
  set
    pin_hash = public.hash_staff_pin(p_new_pin),
    updated_at = now()
  where id = v_staff.id;

  if v_token is not null then
    delete from public.staff_sessions
    where staff_id = v_staff.id
      and token is distinct from v_token;
  else
    delete from public.staff_sessions where staff_id = v_staff.id;
  end if;

  perform public.log_audit_event(
    'pin_change',
    'Cambió su PIN',
    jsonb_build_object('staff_id', v_staff.id)
  );
end;
$$;

-- prepare_staff_pin_reset: log pin_reset (staff cuyo PIN se reseteó)
create or replace function public.prepare_staff_pin_reset(
  p_business_code text,
  p_staff_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text;
  v_business public.businesses;
  v_staff public.staff;
  v_email text;
  v_pin text;
  v_digits text := '0123456789';
  v_i integer;
begin
  v_code := public.normalize_business_code(p_business_code);
  if v_code is null or length(v_code) < 3 then
    raise exception 'Código de negocio inválido';
  end if;

  if p_staff_id is null then
    raise exception 'Usuario no encontrado';
  end if;

  select * into v_business
  from public.businesses
  where code = v_code;

  if v_business.id is null then
    raise exception 'No encontramos un negocio con ese código';
  end if;

  select * into v_staff
  from public.staff
  where id = p_staff_id
    and business_id = v_business.id
    and active;

  if v_staff.id is null then
    raise exception 'Usuario no encontrado';
  end if;

  if v_staff.role is distinct from 'admin' then
    raise exception 'Solo se puede recuperar el PIN de un administrador';
  end if;

  v_email := coalesce(nullif(trim(v_staff.email), ''), nullif(trim(v_business.email), ''));
  if v_email is null or v_email = '' then
    raise exception 'Este negocio no tiene email de recuperación';
  end if;
  v_email := lower(v_email);

  if v_staff.pin_reset_at is not null and v_staff.pin_reset_at > now() - interval '2 minutes' then
    raise exception 'Ya pediste un PIN hace poco. Esperá un momento e intentá de nuevo';
  end if;

  v_pin := '';
  for v_i in 1..6 loop
    v_pin := v_pin || substr(v_digits, 1 + floor(random() * 10)::integer, 1);
  end loop;

  update public.staff
  set
    pin_hash = public.hash_staff_pin(v_pin),
    pin_reset_at = now(),
    email = coalesce(email, v_email),
    updated_at = now()
  where id = v_staff.id;

  update public.businesses
  set email = coalesce(email, v_email)
  where id = v_business.id;

  delete from public.staff_sessions where staff_id = v_staff.id;

  perform public.log_audit_event_for(
    v_business.id,
    v_staff.id,
    v_staff.name,
    'pin_reset',
    'Reset de PIN por email',
    jsonb_build_object(
      'staff_id', v_staff.id,
      'email', v_email
    )
  );

  return jsonb_build_object(
    'email', v_email,
    'business_name', v_business.name,
    'business_code', v_business.code,
    'staff_name', v_staff.name,
    'pin', v_pin
  );
end;
$$;

revoke all on function public.log_audit_event(text, text, jsonb) from public;
revoke all on function public.log_audit_event_for(uuid, uuid, text, text, text, jsonb) from public;
revoke all on function public.list_audit_events(integer) from public;
revoke all on function public.void_sale(uuid, text) from public;
revoke all on function public.adjust_stock(uuid, text, integer, text) from public;
revoke all on function public.apply_inventory_count(jsonb, text) from public;
revoke all on function public.change_own_pin(text, text) from public;
revoke all on function public.prepare_staff_pin_reset(text, uuid) from public;

grant execute on function public.list_audit_events(integer) to anon, authenticated;
grant execute on function public.void_sale(uuid, text) to anon, authenticated;
grant execute on function public.adjust_stock(uuid, text, integer, text) to anon, authenticated;
grant execute on function public.apply_inventory_count(jsonb, text) to anon, authenticated;
grant execute on function public.change_own_pin(text, text) to anon, authenticated;
grant execute on function public.prepare_staff_pin_reset(text, uuid) to service_role;

-- Helpers solo internos (security definer callers); sin grant a anon/authenticated.
grant execute on function public.log_audit_event(text, text, jsonb) to postgres, service_role;
grant execute on function public.log_audit_event_for(uuid, uuid, text, text, text, jsonb) to postgres, service_role;
