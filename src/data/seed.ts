import type { Product } from '../types'

/** Catálogo de ejemplo. Los códigos son de prueba, para tipear o simular un lector. */
export const SEED_PRODUCTS: Product[] = [
  { id: 'coca-500', barcode: '7791001000017', name: 'Coca-Cola 500 ml', price: 2500, stock: 40, lowStockThreshold: 8, category: 'Bebidas' },
  { id: 'coca-15', barcode: '7791001000024', name: 'Coca-Cola 1,5 L', price: 4200, stock: 18, lowStockThreshold: 5, category: 'Bebidas' },
  { id: 'sprite-500', barcode: '7791001000031', name: 'Sprite 500 ml', price: 2400, stock: 30, lowStockThreshold: 8, category: 'Bebidas' },
  { id: 'agua-500', barcode: '7791001000048', name: 'Agua 500 ml', price: 1500, stock: 48, lowStockThreshold: 10, category: 'Bebidas' },
  { id: 'speed-250', barcode: '7791001000055', name: 'Speed 250 ml', price: 1600, stock: 26, lowStockThreshold: 6, category: 'Bebidas' },
  { id: 'alfajor', barcode: '7791001000062', name: 'Alfajor de chocolate', price: 1800, stock: 36, lowStockThreshold: 10, category: 'Golosinas' },
  { id: 'milka', barcode: '7791001000079', name: 'Chocolate Milka', price: 3500, stock: 16, lowStockThreshold: 5, category: 'Golosinas' },
  { id: 'chicles', barcode: '7791001000086', name: 'Chicles', price: 800, stock: 60, lowStockThreshold: 12, category: 'Golosinas' },
  { id: 'caramelos', barcode: '7791001000093', name: 'Caramelos surtidos', price: 600, stock: 40, lowStockThreshold: 10, category: 'Golosinas' },
  { id: 'turron', barcode: '7791001000130', name: 'Turrón', price: 1300, stock: 0, lowStockThreshold: 5, category: 'Golosinas' },
  { id: 'lays', barcode: '7791001000109', name: 'Papas fritas clásicas', price: 2800, stock: 20, lowStockThreshold: 5, category: 'Snacks' },
  { id: 'oreo', barcode: '7791001000116', name: 'Galletitas de chocolate', price: 2200, stock: 24, lowStockThreshold: 6, category: 'Snacks' },
  { id: 'cafe', barcode: '7791001000123', name: 'Café molido 250 g', price: 5400, stock: 4, lowStockThreshold: 3, category: 'Almacén' },
]
