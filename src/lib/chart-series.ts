import { getPaymentLabel, type PaymentMethod, type Sale } from '../types'
import { filterSalesByRange, type DateRange } from './date-range'
import { roundMoney } from './format'
import { buildSalesSummary, type PaymentBreakdown, type TopProductRow } from './day-summary'
import { getActiveTimeZone, zonedDateKey, zonedHour } from './timezone'

export type ChartPoint = {
  key: string
  label: string
  shortLabel: string
  total: number
  tickets: number
}

export type ChartsBundle = {
  points: ChartPoint[]
  granularity: 'hour' | 'day'
  payments: PaymentBreakdown[]
  topProducts: TopProductRow[]
  ticketCount: number
  itemCount: number
  salesTotal: number
  averageTicket: number
  peak: ChartPoint | null
}

function isSameLocalDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

function eachCalendarDay(range: DateRange): Date[] {
  const days: Date[] = []
  const cursor = new Date(range.from.getFullYear(), range.from.getMonth(), range.from.getDate())
  const last = new Date(range.to.getFullYear(), range.to.getMonth(), range.to.getDate())
  while (cursor.getTime() <= last.getTime()) {
    days.push(new Date(cursor))
    cursor.setDate(cursor.getDate() + 1)
  }
  return days
}

function calendarKey(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function formatDayLabel(date: Date, lang: 'es' | 'en', short: boolean): string {
  const locale = lang === 'en' ? 'en-US' : 'es-AR'
  if (short) {
    return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(date)
  }
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(date)
}

function formatHourLabel(hour: number, lang: 'es' | 'en'): string {
  const date = new Date(2000, 0, 1, hour)
  return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'es-AR', {
    hour: 'numeric',
    hour12: false,
  }).format(date)
}

export function buildDailySalesSeries(
  sales: Sale[],
  range: DateRange,
  lang: 'es' | 'en' = 'es',
  timeZone = getActiveTimeZone(),
): { points: ChartPoint[]; granularity: 'hour' | 'day' } {
  const periodSales = filterSalesByRange(sales, range, timeZone)
  const singleDay = isSameLocalDay(range.from, range.to)

  if (singleDay) {
    const buckets = Array.from({ length: 24 }, (_, hour) => ({
      key: String(hour),
      label: formatHourLabel(hour, lang),
      shortLabel: `${String(hour).padStart(2, '0')}h`,
      total: 0,
      tickets: 0,
    }))
    for (const sale of periodSales) {
      const hour = zonedHour(sale.createdAt, timeZone)
      if (!Number.isFinite(hour) || hour < 0 || hour > 23) continue
      buckets[hour].total = roundMoney(buckets[hour].total + sale.total)
      buckets[hour].tickets += 1
    }
    let first = -1
    let last = -1
    for (let i = 0; i < buckets.length; i += 1) {
      if (buckets[i].tickets <= 0) continue
      if (first === -1) first = i
      last = i
    }
    if (first === -1) {
      return { points: buckets.slice(8, 21), granularity: 'hour' }
    }
    const from = Math.max(0, first - 1)
    const to = Math.min(23, last + 1)
    return { points: buckets.slice(from, to + 1), granularity: 'hour' }
  }

  const map = new Map<string, ChartPoint>()
  for (const day of eachCalendarDay(range)) {
    const key = calendarKey(day)
    map.set(key, {
      key,
      label: formatDayLabel(day, lang, false),
      shortLabel: formatDayLabel(day, lang, true),
      total: 0,
      tickets: 0,
    })
  }
  for (const sale of periodSales) {
    const key = zonedDateKey(new Date(sale.createdAt), timeZone)
    const bucket = map.get(key)
    if (!bucket) continue
    bucket.total = roundMoney(bucket.total + sale.total)
    bucket.tickets += 1
  }
  return { points: [...map.values()], granularity: 'day' }
}

export function buildChartsBundle(
  sales: Sale[],
  products: Parameters<typeof buildSalesSummary>[1],
  range: DateRange,
  lang: 'es' | 'en',
  t: (key: string, params?: Record<string, string | number>) => string,
): ChartsBundle {
  const timeZone = getActiveTimeZone()
  const summary = buildSalesSummary(sales, products, range)
  const series = buildDailySalesSeries(sales, range, lang, timeZone)
  const payments = summary.payments.map((row) => ({
    ...row,
    label: getPaymentLabel(row.method, t),
  }))
  let peak: ChartPoint | null = null
  for (const point of series.points) {
    if (point.total <= 0) continue
    if (!peak || point.total > peak.total) peak = point
  }

  return {
    points: series.points,
    granularity: series.granularity,
    payments,
    topProducts: summary.topProducts,
    ticketCount: summary.ticketCount,
    itemCount: summary.itemCount,
    salesTotal: summary.salesTotal,
    averageTicket: summary.averageTicket,
    peak,
  }
}

/** Hex colors for SVG pie (CSS vars are unreliable inside conic-gradient). */
export const PAYMENT_CHART_COLORS: Record<PaymentMethod, string> = {
  efectivo: '#0d7377',
  debito: '#095456',
  credito: '#0f766e',
  transferencia: '#b45309',
}

export type PieSlice = {
  method: PaymentMethod
  label: string
  color: string
  share: number
  startAngle: number
  endAngle: number
}

export function buildPaymentPieSlices(payments: PaymentBreakdown[]): PieSlice[] {
  let angle = -Math.PI / 2
  const slices: PieSlice[] = []
  for (const row of payments) {
    if (row.share <= 0) continue
    const sweep = row.share * Math.PI * 2
    const startAngle = angle
    const endAngle = angle + sweep
    slices.push({
      method: row.method,
      label: row.label,
      color: PAYMENT_CHART_COLORS[row.method],
      share: row.share,
      startAngle,
      endAngle,
    })
    angle = endAngle
  }
  return slices
}

function polar(cx: number, cy: number, r: number, angle: number) {
  return { x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) }
}

export function donutPath(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  startAngle: number,
  endAngle: number,
): string {
  const large = endAngle - startAngle > Math.PI ? 1 : 0
  const o0 = polar(cx, cy, outerR, startAngle)
  const o1 = polar(cx, cy, outerR, endAngle)
  const i0 = polar(cx, cy, innerR, endAngle)
  const i1 = polar(cx, cy, innerR, startAngle)
  return [
    `M ${o0.x} ${o0.y}`,
    `A ${outerR} ${outerR} 0 ${large} 1 ${o1.x} ${o1.y}`,
    `L ${i0.x} ${i0.y}`,
    `A ${innerR} ${innerR} 0 ${large} 0 ${i1.x} ${i1.y}`,
    'Z',
  ].join(' ')
}

export function maxChartValue(points: { total: number }[]): number {
  const max = points.reduce((acc, point) => Math.max(acc, point.total), 0)
  return max > 0 ? max : 1
}

