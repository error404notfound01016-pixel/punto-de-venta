export const STOCK_MOVEMENT_KINDS = [
  { id: 'entrada', label: 'Entrada' },
  { id: 'merma', label: 'Merma' },
] as const

export type StockMovementKind = (typeof STOCK_MOVEMENT_KINDS)[number]['id']

export type StockMovementSource = 'ajuste' | 'inventario'

export type StockMovementPerson = {
  id: string
  name: string
}

export type StockMovement = {
  id: string
  productId: string | null
  productName: string
  productBarcode: string
  kind: StockMovementKind
  quantity: number
  stockBefore: number
  stockAfter: number
  reason: string | null
  source: StockMovementSource
  createdAt: string
  createdBy: StockMovementPerson
}

export type InventoryCountLine = {
  productId: string
  counted: number
}

export type InventoryApplyResult = {
  counted: number
  adjusted: number
  unchanged: number
  reason: string
  movements: StockMovement[]
}

export function stockMovementKindLabel(kind: StockMovementKind, source?: StockMovementSource): string {
  if (source === 'inventario') return 'Inventario'
  return STOCK_MOVEMENT_KINDS.find((item) => item.id === kind)?.label ?? kind
}
