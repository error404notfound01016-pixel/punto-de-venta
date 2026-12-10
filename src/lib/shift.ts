export type ShiftTotals = {
  salesCount: number
  salesTotal: number
  efectivo: number
  debito: number
  credito: number
  transferencia: number
}

export type ShiftPerson = {
  id: string
  name: string
}

export type CashShift = {
  id: string
  status: 'open' | 'closed'
  openedAt: string
  closedAt: string | null
  openingCash: number
  closingCash: number | null
  expectedCash: number
  cashDifference: number | null
  notes: string | null
  openedBy: ShiftPerson
  closedBy: ShiftPerson | null
  totals: ShiftTotals
}

export function emptyTotals(): ShiftTotals {
  return {
    salesCount: 0,
    salesTotal: 0,
    efectivo: 0,
    debito: 0,
    credito: 0,
    transferencia: 0,
  }
}
