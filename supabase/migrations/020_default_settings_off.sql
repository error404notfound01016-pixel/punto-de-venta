-- Defaults de caja desactivados para negocios nuevos.
-- Pegá este archivo en Supabase → SQL Editor → Run (después de 019).

create or replace function public.default_pos_settings_data(p_name text)
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object(
    'businessName', coalesce(nullif(trim(p_name), ''), 'Ventas'),
    'tagline', 'Punto de venta',
    'lowStockThreshold', 5,
    'receiptFooter', 'Comprobante interno, no fiscal',
    'enabledPayments', jsonb_build_array('efectivo', 'debito', 'credito', 'transferencia'),
    'showScanHints', false,
    'scanToastMs', 2500,
    'defaultCategory', 'General',
    'suggestedCategories', jsonb_build_array('Bebidas', 'Golosinas', 'Snacks', 'Almacén', 'General'),
    'defaultStock', 1,
    'showRestoreExamples', true,
    'cashShiftsEnabled', false,
    'kioskModeEnabled', false,
    'autoPrintReceipt', false,
    'discountsEnabled', false,
    'maxDiscountPercent', 50,
    'requirePinAbovePercent', 10
  );
$$;
