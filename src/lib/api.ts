import { SEED_PRODUCTS } from '../data/seed'
import type { CheckoutInput, Product, ProductInput, Sale, SaleItem } from '../types'
import { cleanBarcode } from './catalog'
import { roundMoney } from './format'
import type { ProductRow, SaleItemRow, SaleRow } from './database.types'
import {
  consumeLegacyLocalSettings,
  DEFAULT_SETTINGS,
  normalizeSettings,
  settingsToJson,
  type PosSettings,
} from './settings'
import { requireSupabase } from './supabase'

function toNumber(value: number | string): number {
  return typeof value === 'number' ? value : Number(value)
}

function mapProduct(row: ProductRow): Product {
  return {
    id: row.id,
    barcode: row.barcode,
    name: row.name,
    category: row.category,
    price: toNumber(row.price),
    stock: row.stock,
    lowStockThreshold:
      typeof row.low_stock_threshold === 'number' && Number.isInteger(row.low_stock_threshold)
        ? row.low_stock_threshold
        : DEFAULT_SETTINGS.lowStockThreshold,
  }
}

function mapSale(row: SaleRow, items: SaleItem[]): Sale {
  const total = toNumber(row.total)
  const discountAmount =
    row.discount_amount == null ? 0 : toNumber(row.discount_amount)
  const subtotal =
    row.subtotal == null ? roundMoney(total + discountAmount) : toNumber(row.subtotal)
  return {
    id: row.id,
    number: Number(row.number),
    createdAt: row.created_at,
    total,
    subtotal,
    discountAmount,
    discountPercent:
      row.discount_percent == null ? undefined : toNumber(row.discount_percent),
    discountAuthorizedById: row.discount_authorized_by ?? undefined,
    paymentMethod: row.payment_method,
    amountReceived: row.amount_received == null ? undefined : toNumber(row.amount_received),
    change: row.change_amount == null ? undefined : toNumber(row.change_amount),
    status: row.status === 'voided' ? 'voided' : 'completed',
    shiftId: row.shift_id ?? undefined,
    clientId: row.client_id ?? undefined,
    voidedAt: row.voided_at ?? undefined,
    voidReason: row.void_reason ?? undefined,
    voidedById: row.voided_by ?? undefined,
    items,
  }
}

function mapSaleItem(row: SaleItemRow): SaleItem {
  return {
    productId: row.product_id ?? row.id,
    barcode: row.barcode,
    name: row.name,
    unitPrice: toNumber(row.unit_price),
    quantity: row.quantity,
  }
}

function friendlyError(error: { message?: string } | null | undefined, fallback: string): string {
  const message = error?.message?.trim()
  if (!message) return fallback
  if (message.includes('duplicate key') || message.includes('products_barcode_unique')) {
    return 'Ya existe un producto con ese código'
  }
  if (message.includes('El ticket está vacío')) return 'El ticket está vacío'
  if (message.includes('El monto recibido no alcanza')) return 'El monto recibido no alcanza'
  if (message.includes('No alcanza el stock')) return message.replace(/^ERROR:\s*/i, '')
  if (message.includes('ya no está en el catálogo')) {
    return 'Hay un producto del ticket que ya no está en el catálogo'
  }
  if (message.includes('low_stock_threshold')) {
    return 'Falta actualizar la tabla de productos. Ejecutá supabase/migrations/003_product_low_stock.sql'
  }
  if (message.includes('Tenés que iniciar sesión') || message.includes('iniciar sesión')) {
    return 'Tenés que iniciar sesión'
  }
  if (message.includes('Solo un administrador')) {
    return 'Solo un administrador puede hacer eso'
  }
  if (message.includes('abrir la caja') || message.includes('caja abierta')) {
    return 'Tenés que abrir la caja antes de cobrar'
  }
  if (message.includes('cash_shifts') || message.includes('shift_')) {
    return 'Falta crear los turnos de caja. Ejecutá supabase/migrations/005_cash_shifts.sql'
  }
  if (message.includes('ya está anulado')) return 'Ese ticket ya está anulado'
  if (message.includes('motivo')) return message.replace(/^ERROR:\s*/i, '')
  if (message.includes('void_sale') || message.includes('void_reason')) {
    return 'Falta habilitar anulaciones. Ejecutá supabase/migrations/007_void_sales.sql'
  }
  if (
    message.includes('stock_movements') ||
    message.includes('adjust_stock') ||
    message.includes('list_stock_movements')
  ) {
    return 'Falta habilitar ajustes de stock. Ejecutá supabase/migrations/008_stock_movements.sql'
  }
  if (
    message.includes('descuento') ||
    message.includes('PIN de administrador') ||
    message.includes('contraseña de administrador')
  ) {
    return message.replace(/^ERROR:\s*/i, '')
  }
  if (
    message.includes('discount_') ||
    message.includes('verify_admin_pin') ||
    message.includes('Could not find the function public.checkout_sale')
  ) {
    return 'Falta habilitar descuentos. Ejecutá supabase/migrations/009_ticket_discounts.sql'
  }
  if (message.includes('client_id') || message.includes('identificador de cobro')) {
    if (message.includes('does not exist') || message.includes('column')) {
      return 'Falta habilitar cobros idempotentes. Ejecutá supabase/migrations/011_checkout_idempotency.sql'
    }
    return message.replace(/^ERROR:\s*/i, '')
  }
  return message
}

export async function fetchProducts(): Promise<Product[]> {
  const client = requireSupabase()
  const { data, error } = await client.from('products').select('*').order('name', { ascending: true })
  if (error) throw new Error(friendlyError(error, 'No se pudieron cargar los productos'))
  return (data ?? []).map(mapProduct)
}

export async function fetchSales(): Promise<Sale[]> {
  const client = requireSupabase()
  const { data, error } = await client
    .from('sales')
    .select('*, sale_items(*)')
    .order('number', { ascending: false })
  if (error) throw new Error(friendlyError(error, 'No se pudieron cargar las ventas'))

  return (data ?? []).map((row) => {
    const items = ((row.sale_items as SaleItemRow[] | null) ?? [])
      .map(mapSaleItem)
      .sort((a, b) => a.name.localeCompare(b.name, 'es'))
    const { sale_items: _items, ...sale } = row
    return mapSale(sale as SaleRow, items)
  })
}

export async function upsertProduct(input: ProductInput): Promise<Product> {
  const client = requireSupabase()
  const name = input.name.trim()
  const barcode = cleanBarcode(input.barcode)
  const category = input.category.trim() || DEFAULT_SETTINGS.defaultCategory
  const price = roundMoney(input.price)
  const stock = input.stock
  const lowStockThreshold = input.lowStockThreshold

  if (!name) throw new Error('Ingresá el nombre')
  if (name.length > 80) throw new Error('El nombre es demasiado largo')
  if (!barcode) throw new Error('Ingresá el código de barras')
  if (barcode.length > 32) throw new Error('El código es demasiado largo')
  if (!Number.isFinite(price) || price < 0) throw new Error('El precio no es válido')
  if (!Number.isInteger(stock) || stock < 0) {
    throw new Error('El stock tiene que ser un entero de 0 para arriba')
  }
  if (!Number.isInteger(lowStockThreshold) || lowStockThreshold < 0) {
    throw new Error('El stock bajo tiene que ser un entero de 0 para arriba')
  }

  const payload = {
    name,
    barcode,
    category,
    price,
    stock,
    low_stock_threshold: lowStockThreshold,
  }

  if (input.id) {
    const { data, error } = await client.from('products').update(payload).eq('id', input.id).select('*').single()
    if (error) throw new Error(friendlyError(error, 'No se pudo guardar el producto'))
    return mapProduct(data)
  }

  const { data, error } = await client.from('products').insert(payload).select('*').single()
  if (error) throw new Error(friendlyError(error, 'No se pudo guardar el producto'))
  return mapProduct(data)
}

export async function deleteProduct(id: string): Promise<void> {
  const client = requireSupabase()
  const { error } = await client.from('products').delete().eq('id', id)
  if (error) throw new Error(friendlyError(error, 'No se pudo eliminar el producto'))
}

export async function restoreExampleProducts(businessId: string): Promise<Product[]> {
  const client = requireSupabase()
  if (!businessId) throw new Error('Tenés que iniciar sesión')
  const rows = SEED_PRODUCTS.map((product) => ({
    business_id: businessId,
    barcode: product.barcode,
    name: product.name,
    category: product.category,
    price: product.price,
    stock: product.stock,
    low_stock_threshold: product.lowStockThreshold,
  }))

  const { error } = await client.from('products').upsert(rows, { onConflict: 'business_id,barcode' })
  if (error) throw new Error(friendlyError(error, 'No se pudieron restaurar los productos de ejemplo'))
  return fetchProducts()
}

export async function checkoutSale(
  items: { productId: string; quantity: number }[],
  input: CheckoutInput,
): Promise<Sale> {
  const client = requireSupabase()
  const { data, error } = await client.rpc('checkout_sale', {
    p_items: items.map((item) => ({
      product_id: item.productId,
      quantity: item.quantity,
    })),
    p_payment_method: input.method,
    p_amount_received: input.method === 'efectivo' ? (input.received ?? null) : null,
    p_discount_amount: input.discountAmount != null && input.discountAmount > 0 ? input.discountAmount : null,
    p_discount_percent:
      input.discountPercent != null && input.discountPercent > 0 ? input.discountPercent : null,
    p_admin_pin: input.adminPin?.trim() ? input.adminPin.trim() : null,
    p_client_id: input.clientId?.trim() ? input.clientId.trim() : null,
  })

  if (error) throw new Error(friendlyError(error, 'No se pudo cobrar el ticket'))
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('La respuesta del cobro no es válida')
  }

  const payload = data as Record<string, unknown>
  const rawItems = Array.isArray(payload.items) ? payload.items : []
  const mappedItems: SaleItem[] = rawItems.map((item) => {
    const row = item as Record<string, unknown>
    return {
      productId: String(row.product_id),
      barcode: String(row.barcode),
      name: String(row.name),
      unitPrice: toNumber(row.unit_price as number | string),
      quantity: Number(row.quantity),
    }
  })

  const total = toNumber(payload.total as number | string)
  const discountAmount =
    payload.discount_amount == null ? 0 : toNumber(payload.discount_amount as number | string)
  const subtotal =
    payload.subtotal == null
      ? roundMoney(total + discountAmount)
      : toNumber(payload.subtotal as number | string)

  return {
    id: String(payload.id),
    number: Number(payload.number),
    createdAt: String(payload.created_at),
    total,
    subtotal,
    discountAmount,
    discountPercent:
      payload.discount_percent == null
        ? undefined
        : toNumber(payload.discount_percent as number | string),
    discountAuthorizedById:
      payload.discount_authorized_by == null ? undefined : String(payload.discount_authorized_by),
    paymentMethod: payload.payment_method as Sale['paymentMethod'],
    amountReceived:
      payload.amount_received == null ? undefined : toNumber(payload.amount_received as number | string),
    change: payload.change_amount == null ? undefined : toNumber(payload.change_amount as number | string),
    status: 'completed',
    shiftId: payload.shift_id == null ? undefined : String(payload.shift_id),
    clientId: payload.client_id == null ? undefined : String(payload.client_id),
    items: mappedItems,
  }
}

export async function voidSale(saleId: string, reason: string): Promise<void> {
  const client = requireSupabase()
  const { error } = await client.rpc('void_sale', {
    p_sale_id: saleId,
    p_reason: reason,
  })
  if (error) throw new Error(friendlyError(error, 'No se pudo anular el ticket'))
}

export async function fetchSettings(businessId: string): Promise<PosSettings> {
  const client = requireSupabase()
  if (!businessId) throw new Error('Tenés que iniciar sesión')
  const { data, error } = await client
    .from('pos_settings')
    .select('data')
    .eq('business_id', businessId)
    .maybeSingle()

  if (error) {
    if (error.message.toLowerCase().includes('pos_settings') || error.code === '42P01') {
      throw new Error('Falta crear la tabla de configuración. Ejecutá supabase/migrations/002_settings.sql')
    }
    if (error.message.toLowerCase().includes('business_id') || error.code === '42703') {
      throw new Error('Falta la migración multi-negocio. Ejecutá supabase/migrations/012_businesses.sql')
    }
    throw new Error(friendlyError(error, 'No se pudo cargar la configuración'))
  }

  if (!data) {
    const legacy = consumeLegacyLocalSettings()
    const initial = legacy ?? normalizeSettings(DEFAULT_SETTINGS)
    return savePosSettings(businessId, initial)
  }

  const fromDb = normalizeSettings(data.data)
  const legacy = consumeLegacyLocalSettings()
  if (legacy && JSON.stringify(fromDb) === JSON.stringify(normalizeSettings(DEFAULT_SETTINGS))) {
    return savePosSettings(businessId, legacy)
  }
  return fromDb
}

export async function savePosSettings(businessId: string, settings: PosSettings): Promise<PosSettings> {
  const client = requireSupabase()
  if (!businessId) throw new Error('Tenés que iniciar sesión')
  const normalized = normalizeSettings(settings)
  const { data, error } = await client.rpc('save_pos_settings', {
    p_data: settingsToJson(normalized),
  })

  if (error) {
    if (error.message.toLowerCase().includes('save_pos_settings') || error.code === '42883') {
      throw new Error('Falta la migración de permisos. Ejecutá supabase/migrations/014_cashier_permissions.sql')
    }
    if (error.message.toLowerCase().includes('pos_settings') || error.code === '42P01') {
      throw new Error('Falta crear la tabla de configuración. Ejecutá supabase/migrations/002_settings.sql')
    }
    throw new Error(friendlyError(error, 'No se pudo guardar la configuración'))
  }

  return normalizeSettings(data)
}
