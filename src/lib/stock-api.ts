import {
  stockMovementKindLabel,
  type InventoryApplyResult,
  type InventoryCountLine,
  type StockMovement,
  type StockMovementKind,
  type StockMovementPerson,
  type StockMovementSource,
} from './stock'
import { requireSupabase } from './supabase'

function toInt(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.trunc(value)
  if (typeof value === 'string' && value !== '') return Math.trunc(Number(value))
  return 0
}

function friendlyStockError(error: { message?: string } | null | undefined, fallback: string): string {
  const message = error?.message?.trim()
  if (!message) return fallback
  const clean = message.replace(/^ERROR:\s*/i, '')
  if (
    message.includes('apply_inventory_count') ||
    (message.includes('stock_movements') && message.includes('source'))
  ) {
    return 'Falta habilitar inventario físico. Ejecutá supabase/migrations/010_inventory.sql'
  }
  if (message.includes('stock_movements') || message.includes('adjust_stock') || message.includes('list_stock_movements')) {
    if (message.includes('does not exist') || message.includes('function') || message.includes('relation')) {
      return 'Falta habilitar ajustes de stock. Ejecutá supabase/migrations/008_stock_movements.sql'
    }
  }
  if (message.includes('No alcanza el stock')) return clean
  if (message.includes('motivo') || message.includes('conteo') || message.includes('contados')) return clean
  if (message.includes('cantidad')) return clean
  if (message.includes('tipo de ajuste')) return clean
  if (message.includes('No se encontró el producto') || message.includes('ya no está en el catálogo')) {
    return clean
  }
  if (message.includes('plan Pro') || message.includes('inventario físico es del plan')) {
    return clean.includes('Pro') ? clean : 'El inventario físico es del plan Pro.'
  }
  if (message.includes('Solo un administrador')) return 'Solo un administrador puede hacer eso'
  if (message.includes('iniciar sesión')) return 'Tenés que iniciar sesión'
  return clean || fallback
}

function mapPerson(raw: unknown): StockMovementPerson {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { id: '', name: '' }
  }
  const value = raw as Record<string, unknown>
  return {
    id: String(value.id ?? ''),
    name: String(value.name ?? ''),
  }
}

function mapSource(raw: unknown): StockMovementSource {
  return raw === 'inventario' ? 'inventario' : 'ajuste'
}

function mapMovement(raw: unknown): StockMovement {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('La respuesta del movimiento no es válida')
  }
  const value = raw as Record<string, unknown>
  const kind = value.kind === 'merma' ? 'merma' : 'entrada'
  return {
    id: String(value.id),
    productId: value.product_id == null ? null : String(value.product_id),
    productName: String(value.product_name ?? ''),
    productBarcode: String(value.product_barcode ?? ''),
    kind,
    quantity: toInt(value.quantity),
    stockBefore: toInt(value.stock_before),
    stockAfter: toInt(value.stock_after),
    reason: value.reason == null || value.reason === '' ? null : String(value.reason),
    source: mapSource(value.source),
    createdAt: String(value.created_at),
    createdBy: mapPerson(value.created_by),
  }
}

export async function adjustStock(input: {
  productId: string
  kind: StockMovementKind
  quantity: number
  reason?: string
}): Promise<StockMovement> {
  const client = requireSupabase()
  const { data, error } = await client.rpc('adjust_stock', {
    p_product_id: input.productId,
    p_kind: input.kind,
    p_quantity: input.quantity,
    p_reason: input.reason?.trim() ? input.reason.trim() : null,
  })
  if (error) throw new Error(friendlyStockError(error, 'No se pudo ajustar el stock'))
  return mapMovement(data)
}

export async function fetchStockMovements(options?: {
  productId?: string
  limit?: number
}): Promise<StockMovement[]> {
  const client = requireSupabase()
  const { data, error } = await client.rpc('list_stock_movements', {
    p_product_id: options?.productId ?? null,
    p_limit: options?.limit ?? 50,
  })
  if (error) throw new Error(friendlyStockError(error, 'No se pudieron cargar los movimientos'))
  if (!Array.isArray(data)) return []
  return data.map(mapMovement)
}

export async function applyInventoryCount(
  lines: InventoryCountLine[],
  reason: string,
): Promise<InventoryApplyResult> {
  const client = requireSupabase()
  const { data, error } = await client.rpc('apply_inventory_count', {
    p_counts: lines.map((line) => ({
      product_id: line.productId,
      counted: line.counted,
    })),
    p_reason: reason.trim(),
  })
  if (error) throw new Error(friendlyStockError(error, 'No se pudo aplicar el inventario'))
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('La respuesta del inventario no es válida')
  }
  const value = data as Record<string, unknown>
  const rawMovements = Array.isArray(value.movements) ? value.movements : []
  return {
    counted: toInt(value.counted),
    adjusted: toInt(value.adjusted),
    unchanged: toInt(value.unchanged),
    reason: String(value.reason ?? reason),
    movements: rawMovements.map(mapMovement),
  }
}

export { stockMovementKindLabel }
