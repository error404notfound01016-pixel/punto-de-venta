import type { CashShift } from './shift'
import { buildSalesSummary } from './day-summary'
import {
  filterSalesByRange,
  presetDateRange,
  rangeStamp,
  type DateRange,
} from './date-range'
import {
  downloadTable,
  reportStamp,
  type ExportFormat,
  type TableRows,
} from './export-formats'
import { formatDateTime, paymentLabel, ticketNumber } from './format'
import type { Product, Sale } from '../types'

function periodSales(sales: Sale[], range: DateRange): Sale[] {
  return filterSalesByRange(sales, range).sort((a, b) => a.number - b.number)
}

function buildPeriodTicketsRows(
  sales: Sale[],
  range: DateRange,
): { rows: TableRows; count: number } {
  const rows: TableRows = [
    [
      'Ticket',
      'Fecha',
      'Estado',
      'Pago',
      'Subtotal',
      'Descuento',
      'Total',
      'Recibido',
      'Vuelto',
      'Sync',
    ],
  ]

  const list = periodSales(sales, range)
  for (const sale of list) {
    rows.push([
      ticketNumber(sale.number),
      formatDateTime(sale.createdAt),
      sale.status === 'voided' ? 'anulado' : 'cobrado',
      paymentLabel(sale.paymentMethod),
      sale.subtotal,
      sale.discountAmount,
      sale.total,
      sale.amountReceived ?? '',
      sale.change ?? '',
      sale.syncStatus === 'pending' ? 'pendiente' : 'ok',
    ])
  }
  return { rows, count: list.length }
}

function buildPeriodItemsRows(
  sales: Sale[],
  range: DateRange,
): { rows: TableRows; count: number } {
  const rows: TableRows = [
    ['Ticket', 'Fecha', 'Producto', 'Codigo', 'Cantidad', 'Precio unit.', 'Subtotal linea'],
  ]

  const list = periodSales(sales, range)
  let lineCount = 0
  for (const sale of list) {
    for (const item of sale.items) {
      lineCount += 1
      rows.push([
        ticketNumber(sale.number),
        formatDateTime(sale.createdAt),
        item.name,
        item.barcode,
        item.quantity,
        item.unitPrice,
        Math.round(item.unitPrice * item.quantity * 100) / 100,
      ])
    }
  }
  return { rows, count: lineCount }
}

function buildPeriodSummaryRows(
  sales: Sale[],
  products: Product[],
  range: DateRange,
): { rows: TableRows; count: number } {
  const summary = buildSalesSummary(sales, products, range)
  const rows: TableRows = [
    ['Concepto', 'Valor'],
    ['Periodo', summary.dateLabel],
    ['Tickets', summary.ticketCount],
    ['Articulos', summary.itemCount],
    ['Total cobrado', summary.salesTotal],
    ['Ticket promedio', summary.averageTicket],
    [],
    ['Medio de pago', 'Tickets', 'Total'],
    ...summary.payments.map((row) => [row.label, row.count, row.total]),
    [],
    ['Producto', 'Codigo', 'Cantidad', 'Total'],
    ...summary.topProducts.map((row) => [row.name, row.barcode, row.quantity, row.total]),
    [],
    ['Stock bajo', 'Categoria', 'Stock', 'Umbral'],
    ...summary.lowStock.map((product) => [
      product.name,
      product.category,
      product.stock,
      product.lowStockThreshold,
    ]),
  ]
  return { rows, count: summary.ticketCount }
}

function buildLowStockRows(products: Product[]): { rows: TableRows; count: number } {
  const rows: TableRows = [['Producto', 'Codigo', 'Categoria', 'Stock', 'Umbral', 'Precio']]
  const list = [...products]
    .filter((product) => product.stock <= product.lowStockThreshold)
    .sort((a, b) => a.stock - b.stock || a.name.localeCompare(b.name, 'es'))

  for (const product of list) {
    rows.push([
      product.name,
      product.barcode,
      product.category,
      product.stock,
      product.lowStockThreshold,
      product.price,
    ])
  }
  return { rows, count: list.length }
}

function buildShiftRows(
  shift: CashShift,
  sales: Sale[],
): { rows: TableRows; count: number; stamp: string } {
  const shiftSales = sales
    .filter((sale) => sale.shiftId === shift.id && sale.status !== 'voided')
    .sort((a, b) => a.number - b.number)

  const rows: TableRows = [
    ['Campo', 'Valor'],
    ['Turno', shift.id],
    ['Estado', shift.status === 'open' ? 'abierto' : 'cerrado'],
    ['Apertura', formatDateTime(shift.openedAt)],
    ['Cierre', shift.closedAt ? formatDateTime(shift.closedAt) : ''],
    ['Abrio', shift.openedBy.name],
    ['Cerro', shift.closedBy?.name ?? ''],
    ['Efectivo inicial', shift.openingCash],
    ['Efectivo esperado', shift.expectedCash],
    ['Efectivo contado', shift.closingCash ?? ''],
    ['Diferencia', shift.cashDifference ?? ''],
    ['Notas', shift.notes ?? ''],
    ['Tickets', shift.totals.salesCount],
    ['Total ventas', shift.totals.salesTotal],
    ['Efectivo', shift.totals.efectivo],
    ['Debito', shift.totals.debito],
    ['Credito', shift.totals.credito],
    ['Transferencia', shift.totals.transferencia],
    [],
    ['Ticket', 'Fecha', 'Pago', 'Subtotal', 'Descuento', 'Total', 'Recibido', 'Vuelto'],
  ]

  for (const sale of shiftSales) {
    rows.push([
      ticketNumber(sale.number),
      formatDateTime(sale.createdAt),
      paymentLabel(sale.paymentMethod),
      sale.subtotal,
      sale.discountAmount,
      sale.total,
      sale.amountReceived ?? '',
      sale.change ?? '',
    ])
  }

  const stamp = shift.closedAt ? reportStamp(new Date(shift.closedAt)) : reportStamp()

  return { rows, count: shiftSales.length, stamp }
}

function resolveRange(range?: DateRange, now = new Date()): DateRange {
  return range ?? presetDateRange('today', now)
}

export function exportDayTickets(
  sales: Sale[],
  format: ExportFormat,
  rangeOrNow?: DateRange | Date,
): number {
  const range =
    rangeOrNow instanceof Date || rangeOrNow == null
      ? resolveRange(undefined, rangeOrNow)
      : rangeOrNow
  const { rows, count } = buildPeriodTicketsRows(sales, range)
  downloadTable({
    basename: `ventas-${rangeStamp(range)}`,
    title: 'Tickets',
    rows,
    format,
  })
  return count
}

export function exportDayItems(
  sales: Sale[],
  format: ExportFormat,
  rangeOrNow?: DateRange | Date,
): number {
  const range =
    rangeOrNow instanceof Date || rangeOrNow == null
      ? resolveRange(undefined, rangeOrNow)
      : rangeOrNow
  const { rows, count } = buildPeriodItemsRows(sales, range)
  downloadTable({
    basename: `items-${rangeStamp(range)}`,
    title: 'Ítems vendidos',
    rows,
    format,
  })
  return count
}

export function exportDaySummary(
  sales: Sale[],
  products: Product[],
  format: ExportFormat,
  rangeOrNow?: DateRange | Date,
): number {
  const range =
    rangeOrNow instanceof Date || rangeOrNow == null
      ? resolveRange(undefined, rangeOrNow)
      : rangeOrNow
  const { rows, count } = buildPeriodSummaryRows(sales, products, range)
  downloadTable({
    basename: `resumen-${rangeStamp(range)}`,
    title: 'Resumen de ventas',
    rows,
    format,
  })
  return count
}

export function exportLowStock(
  products: Product[],
  format: ExportFormat,
  now = new Date(),
): number {
  const { rows, count } = buildLowStockRows(products)
  downloadTable({
    basename: `stock-bajo-${reportStamp(now)}`,
    title: 'Stock bajo',
    rows,
    format,
  })
  return count
}

export function exportShift(
  shift: CashShift,
  sales: Sale[],
  format: ExportFormat,
): number {
  const { rows, count, stamp } = buildShiftRows(shift, sales)
  downloadTable({
    basename: `turno-${stamp}`,
    title: 'Turno / caja',
    rows,
    format,
  })
  return count
}

/** @deprecated usar exportDaySummary(format) */
export function exportDaySummaryCsv(sales: Sale[], products: Product[], now = new Date()) {
  return exportDaySummary(sales, products, 'csv', now)
}
