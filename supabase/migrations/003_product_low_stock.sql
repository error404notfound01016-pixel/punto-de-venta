-- Umbral de stock bajo por producto.
-- Pegá este archivo en Supabase → SQL Editor → Run.

alter table public.products
  add column if not exists low_stock_threshold integer;

update public.products
set low_stock_threshold = 5
where low_stock_threshold is null;

alter table public.products
  alter column low_stock_threshold set default 5;

alter table public.products
  alter column low_stock_threshold set not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'products_low_stock_threshold_check'
  ) then
    alter table public.products
      add constraint products_low_stock_threshold_check
      check (low_stock_threshold >= 0);
  end if;
end $$;
