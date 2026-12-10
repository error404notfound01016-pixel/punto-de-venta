import { createContext, useContext } from 'react'
import type { CashShift } from './lib/shift'

export type ShiftStatus = 'loading' | 'ready' | 'error'

export type ShiftValue = {
  status: ShiftStatus
  error: string | null
  busy: boolean
  current: CashShift | null
  isOpen: boolean
  refresh: () => Promise<void>
  open: (openingCash: number) => Promise<CashShift>
  close: (closingCash: number, notes?: string) => Promise<CashShift>
}

export const ShiftContext = createContext<ShiftValue | null>(null)

export function useShift() {
  const value = useContext(ShiftContext)
  if (!value) throw new Error('useShift tiene que usarse dentro de ShiftProvider')
  return value
}
