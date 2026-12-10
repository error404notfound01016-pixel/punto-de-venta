import type { CartLine } from '../types'

const CART_KEY = 'ventas.cart'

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
    // La sesión sigue en memoria si el navegador no puede guardar.
  }
}

function isCartLine(value: unknown): value is CartLine {
  if (!value || typeof value !== 'object') return false
  const line = value as CartLine
  return typeof line.productId === 'string' && Number.isInteger(line.quantity) && line.quantity > 0
}

export function loadCart(): CartLine[] {
  const parsed = readJson(CART_KEY)
  if (!Array.isArray(parsed)) return []
  return parsed.filter(isCartLine)
}

export function saveCart(cart: CartLine[]) {
  writeJson(CART_KEY, cart)
}
