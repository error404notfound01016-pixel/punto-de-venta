import { PAYMENT_METHODS, type PaymentMethod, type Product, type Sale } from '../types'
import { filterSalesByRange, formatRangeLabel, presetDateRange, type DateRange } from './date-range'
import { isLowStock, roundMoney } from './format'

export type PaymentBreakdown = {
  method: PaymentMethod
  label: string
  count: number
  total: number
  share: number
}

export type TopProductRow = {
  key: string
  name: string
  barcode: string
  quantity: number
  total: number
}

export type DaySummary = {
  dateLabel: string
  ticketCount: number
  itemCount: number
  salesTotal: number
  averageTicket: number
  payments: PaymentBreakdown[]
  topProducts: TopProductRow[]
  lowStock: Product[]
}

export function buildSalesSummary(
  sales: Sale[],
  products: Product[],
  range: DateRange,
): DaySummary {
  const periodSales = filterSalesByRange(sales, range)
  const ticketCount = periodSales.length
  const salesTotal = roundMoney(periodSales.reduce((sum, sale) => sum + sale.total, 0))
  const itemCount = periodSales.reduce(
    (sum, sale) => sum + sale.items.reduce((count, item) => count + item.quantity, 0),
    0,
  )
  const averageTicket = ticketCount === 0 ? 0 : roundMoney(salesTotal / ticketCount)

  const paymentMap = new Map<PaymentMethod, { count: number; total: number }>()
  for (const method of PAYMENT_METHODS) {
    paymentMap.set(method.id, { count: 0, total: 0 })
  }
  for (const sale of periodSales) {
    const current = paymentMap.get(sale.paymentMethod) ?? { count: 0, total: 0 }
    current.count += 1
    current.total = roundMoney(current.total + sale.total)
    paymentMap.set(sale.paymentMethod, current)
  }

  const payments: PaymentBreakdown[] = PAYMENT_METHODS.map((method) => {
    const row = paymentMap.get(method.id) ?? { count: 0, total: 0 }
    return {
      method: method.id,
      label: method.label,
      count: row.count,
      total: row.total,
      share: salesTotal > 0 ? row.total / salesTotal : 0,
    }
  }).filter((row) => row.count > 0 || salesTotal === 0)

  const productMap = new Map<string, TopProductRow>()
  for (const sale of periodSales) {
    for (const item of sale.items) {
      const key = item.productId || item.barcode
      const current = productMap.get(key) ?? {
        key,
        name: item.name,
        barcode: item.barcode,
        quantity: 0,
        total: 0,
      }
      current.quantity += item.quantity
      current.total = roundMoney(current.total + item.unitPrice * item.quantity)
      productMap.set(key, current)
    }
  }

  const topProducts = [...productMap.values()]
    .sort((a, b) => b.quantity - a.quantity || b.total - a.total || a.name.localeCompare(b.name, 'es'))
    .slice(0, 8)

  const lowStock = [...products]
    .filter((product) => isLowStock(product))
    .sort((a, b) => a.stock - b.stock || a.name.localeCompare(b.name, 'es'))
    .slice(0, 12)

  return {
    dateLabel: formatRangeLabel(range),
    ticketCount,
    itemCount,
    salesTotal,
    averageTicket,
    payments: salesTotal === 0 ? [] : payments.filter((row) => row.count > 0),
    topProducts,
    lowStock,
  }
}

/** Resumen del día calendario actual. */
export function buildDaySummary(
  sales: Sale[],
  products: Product[],
  now = new Date(),
): DaySummary {
  return buildSalesSummary(sales, products, presetDateRange('today', now))
}
