import type { Sale } from '../types'

export type DateRange = {
  from: Date
  to: Date
}

export type DateRangePreset = 'today' | 'yesterday' | '7d' | '30d' | 'month'

export function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0)
}

export function endOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999)
}

export function toDateInputValue(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function parseDateInput(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2]) - 1
  const day = Number(match[3])
  const date = new Date(year, month, day)
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month ||
    date.getDate() !== day
  ) {
    return null
  }
  return date
}

export function normalizeDateRange(from: Date, to: Date): DateRange {
  const start = startOfLocalDay(from)
  const end = endOfLocalDay(to)
  if (start.getTime() <= end.getTime()) return { from: start, to: end }
  return { from: startOfLocalDay(to), to: endOfLocalDay(from) }
}

export function presetDateRange(preset: DateRangePreset, now = new Date()): DateRange {
  const today = startOfLocalDay(now)
  if (preset === 'today') {
    return normalizeDateRange(today, today)
  }
  if (preset === 'yesterday') {
    const yesterday = new Date(today)
    yesterday.setDate(yesterday.getDate() - 1)
    return normalizeDateRange(yesterday, yesterday)
  }
  if (preset === '7d') {
    const from = new Date(today)
    from.setDate(from.getDate() - 6)
    return normalizeDateRange(from, today)
  }
  if (preset === '30d') {
    const from = new Date(today)
    from.setDate(from.getDate() - 29)
    return normalizeDateRange(from, today)
  }
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1)
  return normalizeDateRange(monthStart, today)
}

export function isInDateRange(iso: string, range: DateRange): boolean {
  const time = new Date(iso).getTime()
  if (!Number.isFinite(time)) return false
  return time >= range.from.getTime() && time <= range.to.getTime()
}

export function filterSalesByRange(sales: Sale[], range: DateRange): Sale[] {
  return sales.filter((sale) => sale.status !== 'voided' && isInDateRange(sale.createdAt, range))
}

export function formatRangeLabel(range: DateRange): string {
  const sameDay =
    range.from.getFullYear() === range.to.getFullYear() &&
    range.from.getMonth() === range.to.getMonth() &&
    range.from.getDate() === range.to.getDate()

  if (sameDay) {
    return new Intl.DateTimeFormat('es-AR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(range.from)
  }

  const fmt = new Intl.DateTimeFormat('es-AR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
  return `${fmt.format(range.from)} – ${fmt.format(range.to)}`
}

export function rangeStamp(range: DateRange): string {
  const sameDay =
    range.from.getFullYear() === range.to.getFullYear() &&
    range.from.getMonth() === range.to.getMonth() &&
    range.from.getDate() === range.to.getDate()
  if (sameDay) return toDateInputValue(range.from)
  return `${toDateInputValue(range.from)}_${toDateInputValue(range.to)}`
}
