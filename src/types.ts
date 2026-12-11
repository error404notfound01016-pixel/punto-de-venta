export const PAYMENT_METHODS = [
  { id: 'efectivo', label: 'Efectivo' },
  { id: 'debito', label: 'Débito' },
  { id: 'credito', label: 'Crédito' },
  { id: 'transferencia', label: 'Transferencia' },
] as const

export type PaymentMethod = (typeof PAYMENT_METHODS)[number]['id']

const PAYMENT_LABEL_KEYS: Record<PaymentMethod, string> = {
  efectivo: 'payment.cash',
  debito: 'payment.debit',
  credito: 'payment.credit',
  transferencia: 'payment.transfer',
}

/** Localized payment label for UI. Falls back to Spanish PAYMENT_METHODS labels. */
export function getPaymentLabel(
  id: PaymentMethod,
  t: (key: string, params?: Record<string, string | number>) => string,
): string {
  const key = PAYMENT_LABEL_KEYS[id]
  if (key) return t(key)
  return PAYMENT_METHODS.find((item) => item.id === id)?.label ?? id
}

export type Product = {
  id: string
  barcode: string
  name: string
  price: number
  stock: number
  lowStockThreshold: number
  category: string
}

export type ProductInput = {
  id?: string
  name: string
  barcode: string
  category: string
  price: number
  stock: number
  lowStockThreshold: number
}

export type CartLine = {
  productId: string
  quantity: number
}

export type SaleItem = {
  productId: string
  barcode: string
  name: string
  unitPrice: number
  quantity: number
}

export type SaleStatus = 'completed' | 'voided'
export type SaleSyncStatus = 'synced' | 'pending'

export type Sale = {
  id: string
  number: number
  createdAt: string
  items: SaleItem[]
  total: number
  subtotal: number
  discountAmount: number
  discountPercent?: number
  discountAuthorizedById?: string
  paymentMethod: PaymentMethod
  amountReceived?: number
  change?: number
  status: SaleStatus
  shiftId?: string
  voidedAt?: string
  voidReason?: string
  voidedById?: string
  /** Presente en tickets locales todavía no enviados al servidor. */
  syncStatus?: SaleSyncStatus
  clientId?: string
  syncError?: string
}

export type CheckoutInput = {
  method: PaymentMethod
  received?: number
  discountAmount?: number
  discountPercent?: number
  adminPin?: string
  /** Clave de idempotencia: reintentos con el mismo id no crean otro ticket. */
  clientId?: string
}
