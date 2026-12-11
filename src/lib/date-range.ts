import type { Sale } from '../types'
import {
  calendarDayUtcBounds,
  getActiveTimeZone,
  zonedDateKey,
} from './timezone'

export type DateRange = {
  from: Date
  to: Date
}

export type DateRangePreset = 'today' | 'yesterday' | '7d' | '30d' | 'month'

/** Calendar midnight in the *browser* for a Y-M-D (used by date inputs). */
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

function calendarDateFromKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}

function addCalendarDays(date: Date, days: number): Date {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  next.setDate(next.getDate() + days)
  return next
}

export function presetDateRange(
  preset: DateRangePreset,
  now = new Date(),
  timeZone = getActiveTimeZone(),
): DateRange {
  const today = calendarDateFromKey(zonedDateKey(now, timeZone))
  if (preset === 'today') {
    return normalizeDateRange(today, today)
  }
  if (preset === 'yesterday') {
    const yesterday = addCalendarDays(today, -1)
    return normalizeDateRange(yesterday, yesterday)
  }
  if (preset === '7d') {
    return normalizeDateRange(addCalendarDays(today, -6), today)
  }
  if (preset === '30d') {
    return normalizeDateRange(addCalendarDays(today, -29), today)
  }
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1)
  return normalizeDateRange(monthStart, today)
}

/** UTC bounds for a picker DateRange interpreted in the business timezone. */
export function rangeUtcBounds(
  range: DateRange,
  timeZone = getActiveTimeZone(),
): { from: Date; to: Date } {
  const from = calendarDayUtcBounds(
    range.from.getFullYear(),
    range.from.getMonth() + 1,
    range.from.getDate(),
    timeZone,
  ).from
  const to = calendarDayUtcBounds(
    range.to.getFullYear(),
    range.to.getMonth() + 1,
    range.to.getDate(),
    timeZone,
  ).to
  return { from, to }
}

export function isInDateRange(
  iso: string,
  range: DateRange,
  timeZone = getActiveTimeZone(),
): boolean {
  const time = new Date(iso).getTime()
  if (!Number.isFinite(time)) return false
  const bounds = rangeUtcBounds(range, timeZone)
  return time >= bounds.from.getTime() && time <= bounds.to.getTime()
}

export function filterSalesByRange(
  sales: Sale[],
  range: DateRange,
  timeZone = getActiveTimeZone(),
): Sale[] {
  return sales.filter(
    (sale) => sale.status !== 'voided' && isInDateRange(sale.createdAt, range, timeZone),
  )
}

export function formatRangeLabel(
  range: DateRange,
  timeZone = getActiveTimeZone(),
  locale = 'es-AR',
): string {
  const sameDay =
    range.from.getFullYear() === range.to.getFullYear() &&
    range.from.getMonth() === range.to.getMonth() &&
    range.from.getDate() === range.to.getDate()

  // Picker dates are calendar days; format as plain local calendar (not shifting via TZ).
  if (sameDay) {
    return new Intl.DateTimeFormat(locale, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(Date.UTC(range.from.getFullYear(), range.from.getMonth(), range.from.getDate()))
  }

  const fmt = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
  const fromLabel = fmt.format(
    Date.UTC(range.from.getFullYear(), range.from.getMonth(), range.from.getDate()),
  )
  const toLabel = fmt.format(
    Date.UTC(range.to.getFullYear(), range.to.getMonth(), range.to.getDate()),
  )
  void timeZone
  return `${fromLabel} – ${toLabel}`
}

export function rangeStamp(range: DateRange): string {
  const sameDay =
    range.from.getFullYear() === range.to.getFullYear() &&
    range.from.getMonth() === range.to.getMonth() &&
    range.from.getDate() === range.to.getDate()
  if (sameDay) return toDateInputValue(range.from)
  return `${toDateInputValue(range.from)}_${toDateInputValue(range.to)}`
}
