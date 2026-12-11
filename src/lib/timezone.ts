/** Zona horaria del negocio (IANA). Default Argentina. */
export const DEFAULT_TIMEZONE = 'America/Argentina/Buenos_Aires'

export type TimeZoneOption = {
  id: string
  /** Offset típico de referencia, solo informativo en UI */
  offsetLabel: string
}

/**
 * Zonas útiles para el POS (LatAm + comunes).
 * El id es el que usa Intl / date-fns / Postgres.
 */
export const TIMEZONE_OPTIONS: TimeZoneOption[] = [
  { id: 'America/Argentina/Buenos_Aires', offsetLabel: 'UTC−3' },
  { id: 'America/Argentina/Cordoba', offsetLabel: 'UTC−3' },
  { id: 'America/Argentina/Mendoza', offsetLabel: 'UTC−3' },
  { id: 'America/Sao_Paulo', offsetLabel: 'UTC−3' },
  { id: 'America/Montevideo', offsetLabel: 'UTC−3' },
  { id: 'America/Santiago', offsetLabel: 'UTC−3/−4' },
  { id: 'America/Asuncion', offsetLabel: 'UTC−3/−4' },
  { id: 'America/La_Paz', offsetLabel: 'UTC−4' },
  { id: 'America/Caracas', offsetLabel: 'UTC−4' },
  { id: 'America/Bogota', offsetLabel: 'UTC−5' },
  { id: 'America/Lima', offsetLabel: 'UTC−5' },
  { id: 'America/Mexico_City', offsetLabel: 'UTC−6/−5' },
  { id: 'America/New_York', offsetLabel: 'UTC−5/−4' },
  { id: 'America/Chicago', offsetLabel: 'UTC−6/−5' },
  { id: 'America/Denver', offsetLabel: 'UTC−7/−6' },
  { id: 'America/Los_Angeles', offsetLabel: 'UTC−8/−7' },
  { id: 'Europe/Madrid', offsetLabel: 'UTC+1/+2' },
  { id: 'Europe/London', offsetLabel: 'UTC+0/+1' },
  { id: 'UTC', offsetLabel: 'UTC' },
]

const OPTION_IDS = new Set(TIMEZONE_OPTIONS.map((item) => item.id))

let activeTimeZone = DEFAULT_TIMEZONE

export function getActiveTimeZone(): string {
  return activeTimeZone
}

export function setActiveTimeZone(timeZone: string): void {
  activeTimeZone = normalizeTimeZone(timeZone)
}

export function isValidTimeZone(value: string): boolean {
  if (!value.trim()) return false
  try {
    Intl.DateTimeFormat('en-US', { timeZone: value }).format(new Date())
    return true
  } catch {
    return false
  }
}

export function normalizeTimeZone(raw: unknown): string {
  if (typeof raw !== 'string') return DEFAULT_TIMEZONE
  const value = raw.trim()
  if (!value) return DEFAULT_TIMEZONE
  if (OPTION_IDS.has(value) || isValidTimeZone(value)) return value
  return DEFAULT_TIMEZONE
}

export function timeZoneLabel(id: string, lang: 'es' | 'en' = 'es'): string {
  const option = TIMEZONE_OPTIONS.find((item) => item.id === id)
  const city = id.includes('/') ? id.split('/').slice(1).join(' / ').replaceAll('_', ' ') : id
  const offset = option?.offsetLabel ?? currentOffsetLabel(id)
  if (lang === 'en') return `${city} (${offset})`
  return `${city} (${offset})`
}

export function currentOffsetLabel(timeZone: string, now = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      timeZoneName: 'shortOffset',
      hour: 'numeric',
    }).formatToParts(now)
    const name = parts.find((part) => part.type === 'timeZoneName')?.value ?? ''
    // "GMT-3" → "UTC−3"
    const match = /GMT([+-]\d+(?::\d+)?)/i.exec(name)
    if (match) return `UTC${match[1].replace('+', '+').replace('-', '−')}`
    if (name === 'GMT' || name === 'UTC') return 'UTC'
    return name || 'UTC'
  } catch {
    return 'UTC'
  }
}

type ZonedParts = {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
}

export function getZonedParts(date: Date, timeZone: string): ZonedParts {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(date)
  const map = Object.fromEntries(
    parts.filter((part) => part.type !== 'literal').map((part) => [part.type, part.value]),
  ) as Record<string, string>
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(map.hour) % 24,
    minute: Number(map.minute),
    second: Number(map.second),
  }
}

/** YYYY-MM-DD in the given timezone. */
export function zonedDateKey(date: Date, timeZone: string): string {
  const { year, month, day } = getZonedParts(date, timeZone)
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function getTimeZoneOffsetMs(date: Date, timeZone: string): number {
  const zoned = getZonedParts(date, timeZone)
  const asUtc = Date.UTC(
    zoned.year,
    zoned.month - 1,
    zoned.day,
    zoned.hour,
    zoned.minute,
    zoned.second,
  )
  return asUtc - date.getTime()
}

/** Interprets a wall-clock datetime in `timeZone` and returns the UTC Date. */
export function zonedLocalToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  ms: number,
  timeZone: string,
): Date {
  const utcGuess = new Date(Date.UTC(year, month - 1, day, hour, minute, second, ms))
  const offset1 = getTimeZoneOffsetMs(utcGuess, timeZone)
  const instant = new Date(utcGuess.getTime() - offset1)
  const offset2 = getTimeZoneOffsetMs(instant, timeZone)
  if (offset1 === offset2) return instant
  return new Date(utcGuess.getTime() - offset2)
}

export function startOfZonedDay(date: Date, timeZone: string): Date {
  const { year, month, day } = getZonedParts(date, timeZone)
  return zonedLocalToUtc(year, month, day, 0, 0, 0, 0, timeZone)
}

export function endOfZonedDay(date: Date, timeZone: string): Date {
  const { year, month, day } = getZonedParts(date, timeZone)
  return zonedLocalToUtc(year, month, day, 23, 59, 59, 999, timeZone)
}

/** Calendar Y-M-D (from date picker) → UTC bounds in business timezone. */
export function calendarDayUtcBounds(
  year: number,
  month: number,
  day: number,
  timeZone: string,
): { from: Date; to: Date } {
  return {
    from: zonedLocalToUtc(year, month, day, 0, 0, 0, 0, timeZone),
    to: zonedLocalToUtc(year, month, day, 23, 59, 59, 999, timeZone),
  }
}

export function zonedHour(iso: string, timeZone: string): number {
  return getZonedParts(new Date(iso), timeZone).hour
}
