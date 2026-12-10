-- Usuarios del punto de venta: PIN + roles (admin / cajero) y sesiones.
-- Pegá este archivo en Supabase → SQL Editor → Run.

create extension if not exists "pgcrypto" with schema extensions;

do $$
begin
  if not exists (select 1 from pg_type where typname = 'staff_role') then
    create type public.staff_role as enum ('admin', 'cajero');
  end if;
end $$;

create table if not exists public.staff (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  role public.staff_role not null default 'cajero',
  pin_hash text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint staff_name_not_blank check (length(trim(name)) > 0),
  constraint staff_name_unique unique (name)
);

create table if not exists public.staff_sessions (
  token uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.staff (id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists staff_sessions_staff_id_idx on public.staff_sessions (staff_id);
create index if not exists staff_sessions_expires_at_idx on public.staff_sessions (expires_at);
create index if not exists staff_active_name_idx on public.staff (active, name);

drop trigger if exists staff_set_updated_at on public.staff;
create trigger staff_set_updated_at
before update on public.staff
for each row
execute function public.set_updated_at();

-- Helpers de sesión (leen el header x-staff-session enviado por el cliente).
create or replace function public.staff_session_token()
returns uuid
language plpgsql
stable
as $$
declare
  v_raw text;
  v_token uuid;
begin
  begin
    v_raw := nullif(
      trim(both '"' from coalesce(
        current_setting('request.headers', true)::json ->> 'x-staff-session',
        ''
      )),
      ''
    );
  exception
    when others then
      return null;
  end;

  if v_raw is null then
    return null;
  end if;

  begin
    v_token := v_raw::uuid;
  exception
    when others then
      return null;
  end;

  return v_token;
end;
$$;

create or replace function public.current_staff_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select s.id
  from public.staff_sessions sess
  join public.staff s on s.id = sess.staff_id
  where sess.token = public.staff_session_token()
    and sess.expires_at > now()
    and s.active
  limit 1;
$$;

create or replace function public.current_staff_role()
returns public.staff_role
language sql
stable
security definer
set search_path = public
as $$
  select s.role
  from public.staff_sessions sess
  join public.staff s on s.id = sess.staff_id
  where sess.token = public.staff_session_token()
    and sess.expires_at > now()
    and s.active
  limit 1;
$$;

create or replace function public.require_staff()
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  v_id := public.current_staff_id();
  if v_id is null then
    raise exception 'Tenés que iniciar sesión';
  end if;
  return v_id;
end;
$$;

create or replace function public.require_admin()
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_role public.staff_role;
begin
  v_id := public.current_staff_id();
  v_role := public.current_staff_role();
  if v_id is null then
    raise exception 'Tenés que iniciar sesión';
  end if;
  if v_role is distinct from 'admin' then
    raise exception 'Solo un administrador puede hacer eso';
  end if;
  return v_id;
end;
$$;

create or replace function public.validate_staff_pin(p_pin text)
returns void
language plpgsql
immutable
as $$
begin
  if p_pin is null or p_pin !~ '^\d{4,6}$' then
    raise exception 'El PIN tiene que tener entre 4 y 6 dígitos';
  end if;
end;
$$;

create or replace function public.hash_staff_pin(p_pin text)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  perform public.validate_staff_pin(p_pin);
  return extensions.crypt(p_pin, extensions.gen_salt('bf'));
end;
$$;

-- Bootstrap: solo si todavía no hay usuarios.
create or replace function public.create_first_admin(p_name text, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
  v_staff public.staff;
  v_token uuid;
  v_expires timestamptz := now() + interval '12 hours';
begin
  if exists (select 1 from public.staff) then
    raise exception 'Ya hay usuarios. Iniciá sesión con un administrador.';
  end if;

  v_name := trim(p_name);
  if v_name = '' or length(v_name) > 60 then
    raise exception 'Ingresá un nombre válido';
  end if;
  perform public.validate_staff_pin(p_pin);

  insert into public.staff (name, role, pin_hash, active)
  values (v_name, 'admin', public.hash_staff_pin(p_pin), true)
  returning * into v_staff;

  insert into public.staff_sessions (staff_id, expires_at)
  values (v_staff.id, v_expires)
  returning token into v_token;

  return jsonb_build_object(
    'token', v_token,
    'expires_at', v_expires,
    'staff', jsonb_build_object(
      'id', v_staff.id,
      'name', v_staff.name,
      'role', v_staff.role
    )
  );
end;
$$;

create or replace function public.list_staff_for_login()
returns jsonb
language sql
security definer
set search_path = public
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', s.id,
        'name', s.name,
        'role', s.role
      )
      order by s.name
    ),
    '[]'::jsonb
  )
  from public.staff s
  where s.active;
$$;

create or replace function public.staff_login(p_staff_id uuid, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_staff public.staff;
  v_token uuid;
  v_expires timestamptz := now() + interval '12 hours';
begin
  perform public.validate_staff_pin(p_pin);

  select * into v_staff
  from public.staff
  where id = p_staff_id and active;

  if v_staff.id is null then
    raise exception 'Usuario no encontrado';
  end if;

  if v_staff.pin_hash is distinct from extensions.crypt(p_pin, v_staff.pin_hash) then
    raise exception 'PIN incorrecto';
  end if;

  delete from public.staff_sessions
  where staff_id = v_staff.id
     or expires_at <= now();

  insert into public.staff_sessions (staff_id, expires_at)
  values (v_staff.id, v_expires)
  returning token into v_token;

  return jsonb_build_object(
    'token', v_token,
    'expires_at', v_expires,
    'staff', jsonb_build_object(
      'id', v_staff.id,
      'name', v_staff.name,
      'role', v_staff.role
    )
  );
end;
$$;

create or replace function public.staff_logout()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token uuid := public.staff_session_token();
begin
  if v_token is null then
    return;
  end if;
  delete from public.staff_sessions where token = v_token;
end;
$$;

create or replace function public.staff_me()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_name text;
  v_role public.staff_role;
  v_token uuid := public.staff_session_token();
  v_expires timestamptz;
begin
  if v_token is null then
    return null;
  end if;

  select s.id, s.name, s.role, sess.expires_at
  into v_id, v_name, v_role, v_expires
  from public.staff_sessions sess
  join public.staff s on s.id = sess.staff_id
  where sess.token = v_token
    and sess.expires_at > now()
    and s.active;

  if v_id is null then
    delete from public.staff_sessions where token = v_token;
    return null;
  end if;

  return jsonb_build_object(
    'token', v_token,
    'expires_at', v_expires,
    'staff', jsonb_build_object(
      'id', v_id,
      'name', v_name,
      'role', v_role
    )
  );
end;
$$;

create or replace function public.staff_list_admin()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.require_admin();
  return coalesce(
    (
      select jsonb_agg(
        jsonb_build_object(
          'id', s.id,
          'name', s.name,
          'role', s.role,
          'active', s.active,
          'created_at', s.created_at
        )
        order by s.name
      )
      from public.staff s
    ),
    '[]'::jsonb
  );
end;
$$;

create or replace function public.staff_upsert(
  p_id uuid,
  p_name text,
  p_role text,
  p_pin text,
  p_active boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
  v_role public.staff_role;
  v_staff public.staff;
  v_admin_count integer;
begin
  perform public.require_admin();
  v_name := trim(p_name);
  if v_name = '' or length(v_name) > 60 then
    raise exception 'Ingresá un nombre válido';
  end if;

  if p_role not in ('admin', 'cajero') then
    raise exception 'Rol inválido';
  end if;
  v_role := p_role::public.staff_role;

  if p_id is null then
    if p_pin is null then
      raise exception 'Ingresá un PIN para el usuario nuevo';
    end if;
    perform public.validate_staff_pin(p_pin);
    insert into public.staff (name, role, pin_hash, active)
    values (v_name, v_role, public.hash_staff_pin(p_pin), coalesce(p_active, true))
    returning * into v_staff;
  else
    select * into v_staff from public.staff where id = p_id;
    if v_staff.id is null then
      raise exception 'Usuario no encontrado';
    end if;

    if v_staff.role = 'admin' and (v_role = 'cajero' or coalesce(p_active, true) = false) then
      select count(*) into v_admin_count
      from public.staff
      where role = 'admin' and active and id <> p_id;
      if v_admin_count = 0 then
        raise exception 'Tiene que quedar al menos un administrador activo';
      end if;
    end if;

    if p_pin is not null and length(trim(p_pin)) > 0 then
      perform public.validate_staff_pin(p_pin);
      update public.staff
      set
        name = v_name,
        role = v_role,
        active = coalesce(p_active, active),
        pin_hash = public.hash_staff_pin(p_pin),
        updated_at = now()
      where id = p_id
      returning * into v_staff;
    else
      update public.staff
      set
        name = v_name,
        role = v_role,
        active = coalesce(p_active, active),
        updated_at = now()
      where id = p_id
      returning * into v_staff;
    end if;

    if coalesce(p_active, true) = false then
      delete from public.staff_sessions where staff_id = p_id;
    end if;
  end if;

  return jsonb_build_object(
    'id', v_staff.id,
    'name', v_staff.name,
    'role', v_staff.role,
    'active', v_staff.active,
    'created_at', v_staff.created_at
  );
end;
$$;

-- checkout_sale exige sesión iniciada.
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
  v_item jsonb;
  v_product public.products%rowtype;
  v_quantity integer;
  v_total numeric(12, 2) := 0;
  v_change numeric(12, 2);
  v_sale public.sales%rowtype;
  v_items jsonb := '[]'::jsonb;
begin
  v_staff_id := public.require_staff();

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
    'items', v_items,
    'staff_id', v_staff_id
  );
end;
$$;

-- RLS: cerrar acceso anónimo abierto del MVP.
alter table public.staff enable row level security;
alter table public.staff_sessions enable row level security;
alter table public.products enable row level security;
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;
alter table public.pos_settings enable row level security;

drop policy if exists staff_deny_all on public.staff;
create policy staff_deny_all on public.staff
  for all to anon, authenticated
  using (false)
  with check (false);

drop policy if exists staff_sessions_deny_all on public.staff_sessions;
create policy staff_sessions_deny_all on public.staff_sessions
  for all to anon, authenticated
  using (false)
  with check (false);

drop policy if exists products_all on public.products;
drop policy if exists products_select on public.products;
drop policy if exists products_write on public.products;

create policy products_select on public.products
  for select to anon, authenticated
  using (public.current_staff_id() is not null);

create policy products_write on public.products
  for all to anon, authenticated
  using (public.current_staff_role() = 'admin')
  with check (public.current_staff_role() = 'admin');

drop policy if exists sales_all on public.sales;
drop policy if exists sales_select on public.sales;
drop policy if exists sales_insert on public.sales;

create policy sales_select on public.sales
  for select to anon, authenticated
  using (public.current_staff_id() is not null);

create policy sales_insert on public.sales
  for insert to anon, authenticated
  with check (public.current_staff_id() is not null);

drop policy if exists sale_items_all on public.sale_items;
drop policy if exists sale_items_select on public.sale_items;
drop policy if exists sale_items_insert on public.sale_items;

create policy sale_items_select on public.sale_items
  for select to anon, authenticated
  using (public.current_staff_id() is not null);

create policy sale_items_insert on public.sale_items
  for insert to anon, authenticated
  with check (public.current_staff_id() is not null);

drop policy if exists pos_settings_all on public.pos_settings;
drop policy if exists pos_settings_select on public.pos_settings;
drop policy if exists pos_settings_write on public.pos_settings;

create policy pos_settings_select on public.pos_settings
  for select to anon, authenticated
  using (public.current_staff_id() is not null);

create policy pos_settings_write on public.pos_settings
  for all to anon, authenticated
  using (public.current_staff_role() = 'admin')
  with check (public.current_staff_role() = 'admin');

revoke all on function public.create_first_admin(text, text) from public;
revoke all on function public.list_staff_for_login() from public;
revoke all on function public.staff_login(uuid, text) from public;
revoke all on function public.staff_logout() from public;
revoke all on function public.staff_me() from public;
revoke all on function public.staff_list_admin() from public;
revoke all on function public.staff_upsert(uuid, text, text, text, boolean) from public;
revoke all on function public.checkout_sale(jsonb, text, numeric) from public;

grant execute on function public.create_first_admin(text, text) to anon, authenticated;
grant execute on function public.list_staff_for_login() to anon, authenticated;
grant execute on function public.staff_login(uuid, text) to anon, authenticated;
grant execute on function public.staff_logout() to anon, authenticated;
grant execute on function public.staff_me() to anon, authenticated;
grant execute on function public.staff_list_admin() to anon, authenticated;
grant execute on function public.staff_upsert(uuid, text, text, text, boolean) to anon, authenticated;
grant execute on function public.checkout_sale(jsonb, text, numeric) to anon, authenticated;

grant select, insert, update, delete on public.products to anon, authenticated;
grant select, insert on public.sales to anon, authenticated;
grant select, insert on public.sale_items to anon, authenticated;
grant select, insert, update, delete on public.pos_settings to anon, authenticated;
