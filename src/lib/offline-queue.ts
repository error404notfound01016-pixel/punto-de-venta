import { computeTicketDiscount } from './discount'
import { roundMoney } from './format'
import type { CheckoutInput, Product, Sale, SaleItem } from '../types'

const QUEUE_KEY = 'ventas.pendingCheckouts'
const PRODUCTS_CACHE_KEY = 'ventas.productsCache'
const SALES_CACHE_KEY = 'ventas.salesCache'
const LOCAL_NUMBER_KEY = 'ventas.pendingLocalNumber'

export type PendingCheckoutItem = {
  productId: string
  quantity: number
  barcode: string
  name: string
  unitPrice: number
}

export type PendingCheckout = {
  clientId: string
  localNumber: number
  createdAt: string
  items: PendingCheckoutItem[]
  input: CheckoutInput
  subtotal: number
  discountAmount: number
  discountPercent?: number
  total: number
  lastError?: string
}

function readJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key)
    if (raw == null) return undefined
    return JSON.parse(raw) as unknown
  } catch {
    return undefined
  }
}

function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // ignore quota
  }
}

function isPendingItem(value: unknown): value is PendingCheckoutItem {
  if (!value || typeof value !== 'object') return false
  const item = value as PendingCheckoutItem
  return (
    typeof item.productId === 'string' &&
    Number.isInteger(item.quantity) &&
    item.quantity > 0 &&
    typeof item.barcode === 'string' &&
    typeof item.name === 'string' &&
    typeof item.unitPrice === 'number'
  )
}

function isPendingCheckout(value: unknown): value is PendingCheckout {
  if (!value || typeof value !== 'object') return false
  const row = value as PendingCheckout
  return (
    typeof row.clientId === 'string' &&
    Number.isInteger(row.localNumber) &&
    typeof row.createdAt === 'string' &&
    Array.isArray(row.items) &&
    row.items.every(isPendingItem) &&
    row.input != null &&
    typeof row.input === 'object' &&
    typeof row.subtotal === 'number' &&
    typeof row.discountAmount === 'number' &&
    typeof row.total === 'number'
  )
}

export function isNetworkError(err: unknown): boolean {
  if (!(err instanceof Error)) {
    return typeof navigator !== 'undefined' && navigator.onLine === false
  }
  const message = err.message.toLowerCase()
  const name = err.name.toLowerCase()
  if (
    name.includes('network') ||
    name.includes('typeerror') && message.includes('fetch') ||
    message.includes('failed to fetch') ||
    message.includes('networkerror') ||
    message.includes('network request failed') ||
    message.includes('load failed') ||
    message.includes('fetch failed') ||
    message.includes('the internet connection appears to be offline') ||
    message.includes('err_internet_disconnected') ||
    message.includes('err_network') ||
    message.includes('err_connection') ||
    message.includes('timed out') ||
    message.includes('timeout') ||
    message.includes('econnrefused') ||
    message.includes('enotfound')
  ) {
    return true
  }
  // No usar solo navigator.onLine: a veces sigue en true con la API caída.
  return false
}

export function loadPendingQueue(): PendingCheckout[] {
  const parsed = readJson(QUEUE_KEY)
  if (!Array.isArray(parsed)) return []
  return parsed.filter(isPendingCheckout)
}

export function savePendingQueue(queue: PendingCheckout[]) {
  writeJson(QUEUE_KEY, queue)
}

export function loadProductsCache(): Product[] | null {
  const parsed = readJson(PRODUCTS_CACHE_KEY)
  if (!Array.isArray(parsed) || parsed.length === 0) return null
  const list = parsed.filter((item): item is Product => {
    if (!item || typeof item !== 'object') return false
    const product = item as Product
    return (
      typeof product.id === 'string' &&
      typeof product.name === 'string' &&
      typeof product.barcode === 'string' &&
      typeof product.price === 'number' &&
      typeof product.stock === 'number'
    )
  })
  return list.length > 0 ? list : null
}

export function saveProductsCache(products: Product[]) {
  writeJson(PRODUCTS_CACHE_KEY, products)
}

export function loadSalesCache(): Sale[] | null {
  const parsed = readJson(SALES_CACHE_KEY)
  if (!Array.isArray(parsed)) return null
  return parsed as Sale[]
}

export function saveSalesCache(sales: Sale[]) {
  writeJson(
    SALES_CACHE_KEY,
    sales.filter((sale) => sale.syncStatus !== 'pending').slice(0, 200),
  )
}

function nextLocalNumber(): number {
  const raw = readJson(LOCAL_NUMBER_KEY)
  const current = typeof raw === 'number' && Number.isInteger(raw) ? raw : 9000
  const next = current + 1
  writeJson(LOCAL_NUMBER_KEY, next)
  return next
}

export function createClientId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `pending-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

export function buildPendingCheckout(
  products: Product[],
  cart: { productId: string; quantity: number }[],
  input: CheckoutInput,
  clientId = createClientId(),
  t?: (key: string, params?: Record<string, string | number>) => string,
): PendingCheckout | { error: string } {
  const msg = (key: string, params?: Record<string, string | number>, fallback?: string) =>
    t ? t(key, params) : (fallback ?? key)
  const items: PendingCheckoutItem[] = []
  for (const line of cart) {
    const product = products.find((item) => item.id === line.productId)
    if (!product) {
      return {
        error: msg(
          'cart.lineGone',
          undefined,
          'Hay un producto del ticket que ya no está en el catálogo',
        ),
      }
    }
    if (product.stock < line.quantity) {
      return {
        error: msg('cart.insufficientStock', { name: product.name }, `No alcanza el stock de ${product.name}`),
      }
    }
    items.push({
      productId: product.id,
      quantity: line.quantity,
      barcode: product.barcode,
      name: product.name,
      unitPrice: product.price,
    })
  }
  if (items.length === 0) {
    return { error: msg('cart.emptyTicket', undefined, 'El ticket está vacío') }
  }

  const subtotal = roundMoney(items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0))
  const mode = input.discountPercent != null && input.discountPercent > 0 ? 'percent' : 'amount'
  const raw =
    mode === 'percent' ? (input.discountPercent ?? 0) : (input.discountAmount ?? 0)
  const discount = computeTicketDiscount(subtotal, mode, raw)

  return {
    clientId,
    localNumber: nextLocalNumber(),
    createdAt: new Date().toISOString(),
    items,
    input: {
      method: input.method,
      received: input.received,
      discountAmount: input.discountAmount,
      discountPercent: input.discountPercent,
      adminPin: input.adminPin,
      clientId,
    },
    subtotal,
    discountAmount: discount.discountAmount,
    discountPercent: discount.discountAmount > 0 ? discount.discountPercent : undefined,
    total: discount.payable,
  }
}

export function pendingToSale(entry: PendingCheckout): Sale {
  const saleItems: SaleItem[] = entry.items.map((item) => ({
    productId: item.productId,
    barcode: item.barcode,
    name: item.name,
    unitPrice: item.unitPrice,
    quantity: item.quantity,
  }))

  const amountReceived = entry.input.method === 'efectivo' ? entry.input.received : undefined
  const change =
    entry.input.method === 'efectivo' && amountReceived != null
      ? roundMoney(amountReceived - entry.total)
      : undefined

  return {
    id: entry.clientId,
    number: entry.localNumber,
    createdAt: entry.createdAt,
    items: saleItems,
    total: entry.total,
    subtotal: entry.subtotal,
    discountAmount: entry.discountAmount,
    discountPercent: entry.discountPercent,
    paymentMethod: entry.input.method,
    amountReceived,
    change,
    status: 'completed',
    syncStatus: 'pending',
    clientId: entry.clientId,
    syncError: entry.lastError,
  }
}

export function applyOptimisticStock(
  products: Product[],
  items: { productId: string; quantity: number }[],
): Product[] {
  const deltas = new Map<string, number>()
  for (const item of items) {
    deltas.set(item.productId, (deltas.get(item.productId) ?? 0) + item.quantity)
  }
  return products.map((product) => {
    const delta = deltas.get(product.id)
    if (!delta) return product
    return { ...product, stock: Math.max(0, product.stock - delta) }
  })
}

export function restoreOptimisticStock(
  products: Product[],
  items: { productId: string; quantity: number }[],
): Product[] {
  const deltas = new Map<string, number>()
  for (const item of items) {
    deltas.set(item.productId, (deltas.get(item.productId) ?? 0) + item.quantity)
  }
  return products.map((product) => {
    const delta = deltas.get(product.id)
    if (!delta) return product
    return { ...product, stock: product.stock + delta }
  })
}

export function mergeSalesWithPending(serverSales: Sale[], queue: PendingCheckout[]): Sale[] {
  const pending = queue.map(pendingToSale)
  return [...pending, ...serverSales].sort((a, b) => {
    const byDate = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    if (byDate !== 0) return byDate
    return b.number - a.number
  })
}
