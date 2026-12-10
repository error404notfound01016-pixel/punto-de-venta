-- Billing Mercado Pago: suscripciones Pro + eventos de webhook.
-- Pegá este archivo en Supabase → SQL Editor → Run (después de 022).

alter table public.businesses
  add column if not exists mp_preapproval_id text,
  add column if not exists subscription_status text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'businesses_subscription_status_check'
  ) then
    alter table public.businesses
      add constraint businesses_subscription_status_check
      check (
        subscription_status is null
        or subscription_status in ('pending', 'authorized', 'paused', 'cancelled')
      );
  end if;
end $$;

create table if not exists public.billing_subscriptions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  mp_preapproval_id text,
  mp_plan_id text,
  status text not null default 'pending'
    check (status in ('pending', 'authorized', 'paused', 'cancelled')),
  payer_email text,
  external_reference text not null,
  checkout_url text,
  current_period_ends_at timestamptz,
  last_payment_at timestamptz,
  raw jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists billing_subscriptions_mp_preapproval_uidx
  on public.billing_subscriptions (mp_preapproval_id)
  where mp_preapproval_id is not null;

create index if not exists billing_subscriptions_business_id_idx
  on public.billing_subscriptions (business_id, created_at desc);

create index if not exists billing_subscriptions_external_reference_idx
  on public.billing_subscriptions (external_reference);

create table if not exists public.billing_events (
  id uuid primary key default gen_random_uuid(),
  mp_event_id text not null,
  topic text not null,
  payload jsonb not null default '{}'::jsonb,
  processed_at timestamptz not null default now(),
  constraint billing_events_mp_event_id_key unique (mp_event_id)
);

create index if not exists billing_events_topic_idx
  on public.billing_events (topic, processed_at desc);

alter table public.billing_subscriptions enable row level security;
alter table public.billing_events enable row level security;

drop policy if exists billing_subscriptions_deny_all on public.billing_subscriptions;
create policy billing_subscriptions_deny_all on public.billing_subscriptions
  for all using (false) with check (false);

drop policy if exists billing_events_deny_all on public.billing_events;
create policy billing_events_deny_all on public.billing_events
  for all using (false) with check (false);

create or replace function public.billing_external_reference(p_business_id uuid)
returns text
language sql
immutable
as $$
  select 'biz:' || p_business_id::text;
$$;

create or replace function public.prepare_mp_checkout(p_session_token uuid, p_payer_email text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_staff public.staff%rowtype;
  v_business public.businesses%rowtype;
  v_email text;
  v_existing public.billing_subscriptions%rowtype;
begin
  if p_session_token is null then
    raise exception 'Tenés que iniciar sesión';
  end if;

  select s.*
  into v_staff
  from public.staff_sessions sess
  join public.staff s on s.id = sess.staff_id
  where sess.token = p_session_token
    and sess.expires_at > now()
    and s.active
  limit 1;

  if v_staff.id is null then
    raise exception 'Tenés que iniciar sesión';
  end if;
  if v_staff.role is distinct from 'admin' then
    raise exception 'Solo un administrador puede suscribirse a Pro';
  end if;

  select * into v_business from public.businesses where id = v_staff.business_id;
  if v_business.id is null then
    raise exception 'Negocio no encontrado';
  end if;

  v_email := nullif(trim(lower(coalesce(p_payer_email, ''))), '');
  if v_email is null then
    v_email := nullif(trim(lower(coalesce(v_business.email, ''))), '');
  end if;
  if v_email is null then
    v_email := nullif(trim(lower(coalesce(v_staff.email, ''))), '');
  end if;
  if v_email is null or v_email !~* '^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$' then
    raise exception 'Configurá un email de facturación válido (Configuración → Negocio) antes de pagar';
  end if;

  select *
  into v_existing
  from public.billing_subscriptions
  where business_id = v_business.id
    and status = 'authorized'
  order by updated_at desc
  limit 1;

  if v_existing.id is not null
     and v_business.plan = 'pro'
     and (
       v_business.subscription_ends_at is null
       or (v_business.subscription_ends_at at time zone 'utc')::date
          >= (now() at time zone 'utc')::date
     ) then
    return jsonb_build_object(
      'already_active', true,
      'business_id', v_business.id,
      'business_code', v_business.code,
      'business_name', v_business.name,
      'payer_email', v_email,
      'external_reference', public.billing_external_reference(v_business.id),
      'mp_preapproval_id', v_existing.mp_preapproval_id,
      'subscription_status', v_existing.status,
      'subscription_ends_at', v_business.subscription_ends_at
    );
  end if;

  return jsonb_build_object(
    'already_active', false,
    'business_id', v_business.id,
    'business_code', v_business.code,
    'business_name', v_business.name,
    'payer_email', v_email,
    'external_reference', public.billing_external_reference(v_business.id),
    'mp_preapproval_id', v_business.mp_preapproval_id,
    'subscription_status', v_business.subscription_status,
    'subscription_ends_at', v_business.subscription_ends_at
  );
end;
$$;

create or replace function public.get_billing_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_biz uuid;
  v_business public.businesses%rowtype;
  v_sub public.billing_subscriptions%rowtype;
begin
  v_biz := public.require_business();
  if public.current_staff_role() is distinct from 'admin' then
    raise exception 'Solo un administrador puede ver el estado de facturación';
  end if;

  select * into v_business from public.businesses where id = v_biz;

  select *
  into v_sub
  from public.billing_subscriptions
  where business_id = v_biz
  order by
    case status
      when 'authorized' then 0
      when 'pending' then 1
      when 'paused' then 2
      else 3
    end,
    updated_at desc
  limit 1;

  return jsonb_build_object(
    'plan', v_business.plan,
    'subscription_status', v_business.subscription_status,
    'subscription_ends_at', v_business.subscription_ends_at,
    'mp_preapproval_id', v_business.mp_preapproval_id,
    'latest', case
      when v_sub.id is null then null
      else jsonb_build_object(
        'id', v_sub.id,
        'status', v_sub.status,
        'mp_preapproval_id', v_sub.mp_preapproval_id,
        'payer_email', v_sub.payer_email,
        'current_period_ends_at', v_sub.current_period_ends_at,
        'last_payment_at', v_sub.last_payment_at,
        'checkout_url', v_sub.checkout_url,
        'updated_at', v_sub.updated_at
      )
    end
  );
end;
$$;

create or replace function public.record_billing_checkout(
  p_business_id uuid,
  p_external_reference text,
  p_payer_email text,
  p_mp_preapproval_id text,
  p_mp_plan_id text,
  p_checkout_url text,
  p_status text default 'pending',
  p_raw jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_status text := coalesce(nullif(trim(p_status), ''), 'pending');
begin
  if p_business_id is null then
    raise exception 'business_id requerido';
  end if;
  if v_status not in ('pending', 'authorized', 'paused', 'cancelled') then
    raise exception 'Estado de suscripción inválido';
  end if;

  insert into public.billing_subscriptions (
    business_id,
    mp_preapproval_id,
    mp_plan_id,
    status,
    payer_email,
    external_reference,
    checkout_url,
    raw
  )
  values (
    p_business_id,
    nullif(trim(p_mp_preapproval_id), ''),
    nullif(trim(p_mp_plan_id), ''),
    v_status,
    nullif(trim(lower(p_payer_email)), ''),
    coalesce(nullif(trim(p_external_reference), ''), public.billing_external_reference(p_business_id)),
    nullif(trim(p_checkout_url), ''),
    coalesce(p_raw, '{}'::jsonb)
  )
  returning id into v_id;

  update public.businesses
  set
    mp_preapproval_id = coalesce(nullif(trim(p_mp_preapproval_id), ''), mp_preapproval_id),
    subscription_status = v_status,
    plan_updated_at = now()
  where id = p_business_id;

  return v_id;
end;
$$;

create or replace function public.claim_billing_event(
  p_mp_event_id text,
  p_topic text,
  p_payload jsonb default '{}'::jsonb
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inserted boolean := false;
begin
  if nullif(trim(p_mp_event_id), '') is null then
    return false;
  end if;

  begin
    insert into public.billing_events (mp_event_id, topic, payload)
    values (
      trim(p_mp_event_id),
      coalesce(nullif(trim(p_topic), ''), 'unknown'),
      coalesce(p_payload, '{}'::jsonb)
    );
    v_inserted := true;
  exception
    when unique_violation then
      v_inserted := false;
  end;

  return v_inserted;
end;
$$;

create or replace function public.apply_mp_subscription_state(
  p_external_reference text,
  p_mp_preapproval_id text,
  p_status text,
  p_period_ends_at timestamptz default null,
  p_last_payment_at timestamptz default null,
  p_payer_email text default null,
  p_mp_plan_id text default null,
  p_raw jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_business_id uuid;
  v_status text := lower(trim(coalesce(p_status, '')));
  v_ref text := trim(coalesce(p_external_reference, ''));
  v_sub_id uuid;
  v_activate boolean := false;
  v_ends timestamptz;
begin
  if v_status not in ('pending', 'authorized', 'paused', 'cancelled') then
    raise exception 'Estado de suscripción inválido: %', p_status;
  end if;

  if v_ref like 'biz:%' then
    begin
      v_business_id := substr(v_ref, 5)::uuid;
    exception
      when others then
        v_business_id := null;
    end;
  end if;

  if v_business_id is null and nullif(trim(p_mp_preapproval_id), '') is not null then
    select business_id into v_business_id
    from public.billing_subscriptions
    where mp_preapproval_id = trim(p_mp_preapproval_id)
    order by updated_at desc
    limit 1;
  end if;

  if v_business_id is null then
    raise exception 'No se pudo resolver el negocio para la suscripción';
  end if;

  v_ends := p_period_ends_at;
  if v_status = 'authorized' then
    v_activate := true;
    if v_ends is null then
      v_ends := now() + interval '1 month';
    end if;
  end if;

  if nullif(trim(p_mp_preapproval_id), '') is not null then
    update public.billing_subscriptions
    set
      status = v_status,
      mp_plan_id = coalesce(nullif(trim(p_mp_plan_id), ''), mp_plan_id),
      payer_email = coalesce(nullif(trim(lower(coalesce(p_payer_email, ''))), ''), payer_email),
      current_period_ends_at = coalesce(v_ends, current_period_ends_at),
      last_payment_at = coalesce(p_last_payment_at, last_payment_at),
      raw = coalesce(p_raw, raw),
      updated_at = now()
    where mp_preapproval_id = trim(p_mp_preapproval_id)
    returning id into v_sub_id;
  end if;

  if v_sub_id is null then
    select id into v_sub_id
    from public.billing_subscriptions
    where business_id = v_business_id
      and status = 'pending'
    order by created_at desc
    limit 1;
  end if;

  if v_sub_id is not null then
    update public.billing_subscriptions
    set
      mp_preapproval_id = coalesce(nullif(trim(p_mp_preapproval_id), ''), mp_preapproval_id),
      mp_plan_id = coalesce(nullif(trim(p_mp_plan_id), ''), mp_plan_id),
      status = v_status,
      payer_email = coalesce(nullif(trim(lower(coalesce(p_payer_email, ''))), ''), payer_email),
      current_period_ends_at = coalesce(v_ends, current_period_ends_at),
      last_payment_at = coalesce(p_last_payment_at, last_payment_at),
      raw = coalesce(p_raw, raw),
      updated_at = now()
    where id = v_sub_id;
  else
    insert into public.billing_subscriptions (
      business_id,
      mp_preapproval_id,
      mp_plan_id,
      status,
      payer_email,
      external_reference,
      current_period_ends_at,
      last_payment_at,
      raw
    )
    values (
      v_business_id,
      nullif(trim(p_mp_preapproval_id), ''),
      nullif(trim(p_mp_plan_id), ''),
      v_status,
      nullif(trim(lower(coalesce(p_payer_email, ''))), ''),
      coalesce(nullif(v_ref, ''), public.billing_external_reference(v_business_id)),
      v_ends,
      p_last_payment_at,
      coalesce(p_raw, '{}'::jsonb)
    )
    returning id into v_sub_id;
  end if;

  if v_activate then
    update public.businesses
    set
      plan = 'pro',
      subscription_ends_at = v_ends,
      mp_preapproval_id = coalesce(nullif(trim(p_mp_preapproval_id), ''), mp_preapproval_id),
      subscription_status = 'authorized',
      plan_updated_at = now()
    where id = v_business_id;
  elsif v_status in ('cancelled', 'paused') then
    update public.businesses
    set
      mp_preapproval_id = coalesce(nullif(trim(p_mp_preapproval_id), ''), mp_preapproval_id),
      subscription_status = v_status,
      -- Mantener Pro hasta fin de período ya pagado; 022 bloquea ventas al vencer.
      subscription_ends_at = coalesce(v_ends, subscription_ends_at),
      plan_updated_at = now()
    where id = v_business_id;
  else
    update public.businesses
    set
      mp_preapproval_id = coalesce(nullif(trim(p_mp_preapproval_id), ''), mp_preapproval_id),
      subscription_status = v_status,
      plan_updated_at = now()
    where id = v_business_id;
  end if;

  -- Si el período ya venció y no está authorized, bajar a free.
  if v_status in ('cancelled', 'paused')
     and exists (
       select 1
       from public.businesses b
       where b.id = v_business_id
         and b.subscription_ends_at is not null
         and (b.subscription_ends_at at time zone 'utc')::date
             < (now() at time zone 'utc')::date
     ) then
    update public.businesses
    set
      plan = 'free',
      plan_updated_at = now()
    where id = v_business_id
      and code is distinct from 'DEMO';
  end if;

  return jsonb_build_object(
    'business_id', v_business_id,
    'subscription_id', v_sub_id,
    'status', v_status,
    'activated', v_activate,
    'period_ends_at', v_ends
  );
end;
$$;

-- Incluir subscription_status en entitlements para la UI.
create or replace function public.build_business_entitlements(p_business_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_status text;
  v_trial timestamptz;
  v_subscription_ends timestamptz;
  v_subscription_status text;
  v_pro boolean;
begin
  v_status := public.business_plan_status(p_business_id);
  select trial_ends_at, subscription_ends_at, subscription_status
  into v_trial, v_subscription_ends, v_subscription_status
  from public.businesses
  where id = p_business_id;
  v_pro := v_status in ('pro', 'trial');

  return jsonb_build_object(
    'status', v_status,
    'trial_ends_at', v_trial,
    'subscription_ends_at', v_subscription_ends,
    'subscription_status', v_subscription_status,
    'staff_limit', case when v_pro then null else 2 end,
    'features', jsonb_build_object(
      'inventory', v_pro,
      'audit', v_pro,
      'export', v_pro,
      'unlimited_staff', v_pro
    )
  );
end;
$$;

revoke all on function public.billing_external_reference(uuid) from public;
revoke all on function public.prepare_mp_checkout(uuid, text) from public;
revoke all on function public.get_billing_status() from public;
revoke all on function public.record_billing_checkout(uuid, text, text, text, text, text, text, jsonb) from public;
revoke all on function public.claim_billing_event(text, text, jsonb) from public;
revoke all on function public.apply_mp_subscription_state(text, text, text, timestamptz, timestamptz, text, text, jsonb) from public;

grant execute on function public.prepare_mp_checkout(uuid, text) to service_role;
grant execute on function public.get_billing_status() to anon, authenticated;
grant execute on function public.record_billing_checkout(uuid, text, text, text, text, text, text, jsonb) to service_role;
grant execute on function public.claim_billing_event(text, text, jsonb) to service_role;
grant execute on function public.apply_mp_subscription_state(text, text, text, timestamptz, timestamptz, text, text, jsonb) to service_role;
