import type { Product } from '../types'

export function cleanBarcode(value: string): string {
  return value.replace(/\s/g, '')
}

export function productMatches(product: Product, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  return (
    product.barcode.toLowerCase().includes(q) ||
    product.name.toLowerCase().includes(q) ||
    product.category.toLowerCase().includes(q)
  )
}

export function isBarcodeQuery(query: string): boolean {
  return /^\d{6,}$/.test(cleanBarcode(query))
}
