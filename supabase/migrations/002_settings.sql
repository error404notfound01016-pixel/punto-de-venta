-- Configuración del punto de venta (una sola fila).
-- Pegá este archivo en Supabase → SQL Editor → Run.

create table if not exists public.pos_settings (
  id text primary key default 'main' check (id = 'main'),
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create or replace function public.set_pos_settings_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists pos_settings_set_updated_at on public.pos_settings;
create trigger pos_settings_set_updated_at
before update on public.pos_settings
for each row
execute function public.set_pos_settings_updated_at();

insert into public.pos_settings (id, data)
values (
  'main',
  jsonb_build_object(
    'businessName', 'Ventas',
    'tagline', 'Punto de venta',
    'lowStockThreshold', 5,
    'receiptFooter', 'Comprobante interno, no fiscal',
    'enabledPayments', jsonb_build_array('efectivo', 'debito', 'credito', 'transferencia'),
    'showScanHints', true
  )
)
on conflict (id) do nothing;

alter table public.pos_settings enable row level security;

drop policy if exists pos_settings_all on public.pos_settings;
create policy pos_settings_all on public.pos_settings
  for all to anon, authenticated
  using (true)
  with check (true);

grant select, insert, update, delete on public.pos_settings to anon, authenticated;
