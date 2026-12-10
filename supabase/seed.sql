-- Catálogo de ejemplo para un kiosco (negocio DEMO).
-- Corré esto después de 012_businesses.sql. Se puede volver a ejecutar.

insert into public.products (business_id, barcode, name, category, price, stock, low_stock_threshold)
select
  b.id,
  v.barcode,
  v.name,
  v.category,
  v.price,
  v.stock,
  v.low_stock_threshold
from public.businesses b
cross join (
  values
    ('7791001000017', 'Coca-Cola 500 ml', 'Bebidas', 2500::numeric, 40, 8),
    ('7791001000024', 'Coca-Cola 1,5 L', 'Bebidas', 4200, 18, 5),
    ('7791001000031', 'Sprite 500 ml', 'Bebidas', 2400, 30, 8),
    ('7791001000048', 'Agua 500 ml', 'Bebidas', 1500, 48, 10),
    ('7791001000055', 'Speed 250 ml', 'Bebidas', 1600, 26, 6),
    ('7791001000062', 'Alfajor de chocolate', 'Golosinas', 1800, 36, 10),
    ('7791001000079', 'Chocolate Milka', 'Golosinas', 3500, 16, 5),
    ('7791001000086', 'Chicles', 'Golosinas', 800, 60, 12),
    ('7791001000093', 'Caramelos surtidos', 'Golosinas', 600, 40, 10),
    ('7791001000130', 'Turrón', 'Golosinas', 1300, 0, 5),
    ('7791001000109', 'Papas fritas clásicas', 'Snacks', 2800, 20, 5),
    ('7791001000116', 'Galletitas de chocolate', 'Snacks', 2200, 24, 6),
    ('7791001000123', 'Café molido 250 g', 'Almacén', 5400, 4, 3)
) as v(barcode, name, category, price, stock, low_stock_threshold)
where b.code = 'DEMO'
on conflict (business_id, barcode) do update
set
  name = excluded.name,
  category = excluded.category,
  price = excluded.price,
  stock = excluded.stock,
  low_stock_threshold = excluded.low_stock_threshold,
  updated_at = now();
