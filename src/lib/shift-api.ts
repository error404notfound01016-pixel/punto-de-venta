import { emptyTotals, type CashShift, type ShiftPerson, type ShiftTotals } from './shift'
import { requireSupabase } from './supabase'

function toNumber(value: unknown): number {
  if (typeof value === 'number') return value
  if (typeof value === 'string' && value !== '') return Number(value)
  return 0
}

function friendlyShiftError(error: { message?: string } | null | undefined, fallback: string): string {
  const message = error?.message?.trim()
  if (!message) return fallback
  const clean = message.replace(/^ERROR:\s*/i, '')
  if (message.includes('cash_shifts') || message.includes('shift_')) {
    if (message.includes('does not exist') || message.includes('function')) {
      return 'Falta crear los turnos de caja. Ejecutá supabase/migrations/005_cash_shifts.sql'
    }
  }
  if (message.includes('abrir la caja')) return 'Tenés que abrir la caja antes de cobrar'
  if (message.includes('Ya hay una caja abierta')) return 'Ya hay una caja abierta'
  if (message.includes('No hay una caja abierta')) return 'No hay una caja abierta'
  if (message.includes('efectivo inicial') || message.includes('efectivo contado')) return clean
  if (message.includes('iniciar sesión')) return 'Tenés que iniciar sesión'
  return clean || fallback
}

function mapPerson(raw: unknown): ShiftPerson | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const value = raw as Record<string, unknown>
  return {
    id: String(value.id),
    name: String(value.name ?? ''),
  }
}

function mapTotals(raw: unknown): ShiftTotals {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return emptyTotals()
  const value = raw as Record<string, unknown>
  return {
    salesCount: Math.trunc(toNumber(value.sales_count)),
    salesTotal: toNumber(value.sales_total),
    efectivo: toNumber(value.efectivo),
    debito: toNumber(value.debito),
    credito: toNumber(value.credito),
    transferencia: toNumber(value.transferencia),
  }
}

function mapShift(data: unknown): CashShift {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('La respuesta del turno no es válida')
  }
  const value = data as Record<string, unknown>
  const openedBy = mapPerson(value.opened_by)
  if (!openedBy) throw new Error('La respuesta del turno no es válida')
  const status = value.status === 'closed' ? 'closed' : 'open'
  return {
    id: String(value.id),
    status,
    openedAt: String(value.opened_at),
    closedAt: value.closed_at == null ? null : String(value.closed_at),
    openingCash: toNumber(value.opening_cash),
    closingCash: value.closing_cash == null ? null : toNumber(value.closing_cash),
    expectedCash: toNumber(value.expected_cash),
    cashDifference: value.cash_difference == null ? null : toNumber(value.cash_difference),
    notes: value.notes == null || value.notes === '' ? null : String(value.notes),
    openedBy,
    closedBy: mapPerson(value.closed_by),
    totals: mapTotals(value.totals),
  }
}

export async function fetchCurrentShift(): Promise<CashShift | null> {
  const client = requireSupabase()
  const { data, error } = await client.rpc('shift_current')
  if (error) throw new Error(friendlyShiftError(error, 'No se pudo cargar el turno de caja'))
  if (data == null) return null
  return mapShift(data)
}

export async function openShift(openingCash: number): Promise<CashShift> {
  const client = requireSupabase()
  const { data, error } = await client.rpc('shift_open', { p_opening_cash: openingCash })
  if (error) throw new Error(friendlyShiftError(error, 'No se pudo abrir la caja'))
  return mapShift(data)
}

export async function closeShift(closingCash: number, notes?: string): Promise<CashShift> {
  const client = requireSupabase()
  const { data, error } = await client.rpc('shift_close', {
    p_closing_cash: closingCash,
    p_notes: notes?.trim() ? notes.trim() : null,
  })
  if (error) throw new Error(friendlyShiftError(error, 'No se pudo cerrar la caja'))
  return mapShift(data)
}

export async function listShifts(limit = 30): Promise<CashShift[]> {
  const client = requireSupabase()
  const { data, error } = await client.rpc('shift_list', { p_limit: limit })
  if (error) throw new Error(friendlyShiftError(error, 'No se pudieron cargar los cierres'))
  if (!Array.isArray(data)) return []
  return data.map((item) => mapShift(item))
}
