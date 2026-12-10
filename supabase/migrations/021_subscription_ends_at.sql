-- Vencimiento de suscripción Pro (para recordatorio de renovación).
-- Pegá este archivo en Supabase → SQL Editor → Run (después de 020).

alter table public.businesses
  add column if not exists subscription_ends_at timestamptz;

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
  v_pro boolean;
begin
  v_status := public.business_plan_status(p_business_id);
  select trial_ends_at, subscription_ends_at
  into v_trial, v_subscription_ends
  from public.businesses
  where id = p_business_id;
  v_pro := v_status in ('pro', 'trial');

  return jsonb_build_object(
    'status', v_status,
    'trial_ends_at', v_trial,
    'subscription_ends_at', v_subscription_ends,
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
