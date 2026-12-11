import { t as translate, type UiLanguage } from '../i18n'
import { getPaymentLabel, PAYMENT_METHODS, type PaymentMethod, type Product } from '../types'
import { getActiveTimeZone, zonedDateKey } from './timezone'

export const DEFAULT_LOW_STOCK = 5

export function isLowStock(
  product: Pick<Product, 'stock' | 'lowStockThreshold'>,
): boolean {
  return product.stock <= product.lowStockThreshold
}

export function formatMoney(value: number): string {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(value)
}

export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100
}

export function formatDateTime(iso: string, timeZone = getActiveTimeZone()): string {
  return new Intl.DateTimeFormat('es-AR', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone,
  }).format(new Date(iso))
}

export function formatDate(iso: string, timeZone = getActiveTimeZone()): string {
  return new Intl.DateTimeFormat('es-AR', {
    dateStyle: 'medium',
    timeZone,
  }).format(new Date(iso))
}

export function isToday(iso: string, now = new Date(), timeZone = getActiveTimeZone()): boolean {
  return zonedDateKey(new Date(iso), timeZone) === zonedDateKey(now, timeZone)
}

export function ticketNumber(value: number): string {
  return String(value).padStart(4, '0')
}

export function itemCountLabel(count: number, lang?: UiLanguage): string {
  if (lang) {
    return count === 1
      ? translate(lang, 'common.articleOne')
      : translate(lang, 'common.articleMany', { count })
  }
  return count === 1 ? '1 artículo' : `${count} artículos`
}

export function paymentLabel(method: PaymentMethod, lang?: UiLanguage): string {
  if (lang) {
    return getPaymentLabel(method, (key, params) => translate(lang, key, params))
  }
  return PAYMENT_METHODS.find((item) => item.id === method)?.label ?? method
}

export function stockLabel(
  stock: number,
  lowStockThreshold = DEFAULT_LOW_STOCK,
  lang?: UiLanguage,
): string {
  if (lang) {
    if (stock <= 0) return translate(lang, 'common.noStock')
    if (stock <= lowStockThreshold) return translate(lang, 'common.stockLeft', { stock })
    return translate(lang, 'common.stockUnits', { stock })
  }
  if (stock <= 0) return 'Sin stock'
  if (stock <= lowStockThreshold) return `Quedan ${stock}`
  return `${stock} u.`
}

export function cashSuggestions(total: number): number[] {
  const suggestions = new Set<number>([Math.max(0, roundMoney(total))])
  const roundTo = total >= 20000 ? 10000 : total >= 5000 ? 1000 : 500
  if (roundTo > 0) {
    const rounded = Math.ceil(total / roundTo) * roundTo
    if (rounded > total) suggestions.add(rounded)
  }
  for (const bill of [1000, 2000, 5000, 10000, 20000, 50000]) {
    if (bill > total) suggestions.add(bill)
  }
  return [...suggestions].sort((a, b) => a - b).slice(0, 4)
}
