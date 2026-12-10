import { createContext, useContext } from 'react'
import type { StockMovement, StockMovementKind } from './lib/stock'
import type { CheckoutInput, Product, ProductInput, Sale } from './types'

export type PricedLine = {
  product: Product
  quantity: number
  subtotal: number
}

export type CartResult =
  | { ok: true; name: string; quantity: number }
  | { ok: false; error: string }

export type SaveResult = { ok: true; product: Product } | { ok: false; error: string }

export type CheckoutResult = { ok: true; sale: Sale } | { ok: false; error: string }

export type SyncPendingResult = {
  synced: number
  failed: number
  error: string | null
}

export type StoreStatus = 'loading' | 'ready' | 'error' | 'missing-config'

export type StoreValue = {
  status: StoreStatus
  error: string | null
  busy: boolean
  isOffline: boolean
  pendingCount: number
  syncingPending: boolean
  products: Product[]
  sales: Sale[]
  lines: PricedLine[]
  total: number
  itemCount: number
  refresh: () => Promise<void>
  syncPending: () => Promise<SyncPendingResult>
  addToCart: (productId: string) => CartResult
  setQty: (productId: string, quantity: number) => CartResult
  removeFromCart: (productId: string) => void
  clearCart: () => void
  checkout: (input: CheckoutInput) => Promise<CheckoutResult>
  voidSale: (saleId: string, reason: string) => Promise<string | null>
  adjustStock: (input: {
    productId: string
    kind: StockMovementKind
    quantity: number
    reason?: string
  }) => Promise<{ ok: true; movement: StockMovement } | { ok: false; error: string }>
  saveProduct: (input: ProductInput) => Promise<SaveResult>
  removeProduct: (id: string) => Promise<string | null>
  restoreExamples: () => Promise<string | null>
}

export const StoreContext = createContext<StoreValue | null>(null)

export function useStore() {
  const value = useContext(StoreContext)
  if (!value) throw new Error('useStore tiene que usarse dentro de StoreProvider')
  return value
}
