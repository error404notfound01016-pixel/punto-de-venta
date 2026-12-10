import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { closeShift, fetchCurrentShift, openShift } from './lib/shift-api'
import type { CashShift } from './lib/shift'
import { isSupabaseConfigured } from './lib/supabase'
import { ShiftContext, type ShiftStatus, type ShiftValue } from './shift-context'

export function ShiftProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<ShiftStatus>(() => (isSupabaseConfigured ? 'loading' : 'ready'))
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [current, setCurrent] = useState<CashShift | null>(null)
  const busyRef = useRef(false)

  const refresh = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setCurrent(null)
      setStatus('ready')
      setError(null)
      return
    }

    setStatus((value) => (value === 'ready' ? value : 'loading'))
    setError(null)
    try {
      const next = await fetchCurrentShift()
      setCurrent(next)
      setStatus('ready')
    } catch (err) {
      setCurrent(null)
      setError(err instanceof Error ? err.message : 'No se pudo cargar el turno de caja')
      setStatus('error')
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const value = useMemo<ShiftValue>(() => {
    const withBusy = async <T,>(action: () => Promise<T>): Promise<T> => {
      if (busyRef.current) throw new Error('Hay otra operación en curso')
      busyRef.current = true
      setBusy(true)
      try {
        return await action()
      } finally {
        busyRef.current = false
        setBusy(false)
      }
    }

    return {
      status,
      error,
      busy,
      current,
      isOpen: current?.status === 'open',
      refresh,
      open: async (openingCash) => {
        const next = await withBusy(() => openShift(openingCash))
        setCurrent(next)
        setStatus('ready')
        setError(null)
        return next
      },
      close: async (closingCash, notes) => {
        const next = await withBusy(() => closeShift(closingCash, notes))
        setCurrent(null)
        setStatus('ready')
        setError(null)
        return next
      },
    }
  }, [status, error, busy, current, refresh])

  return <ShiftContext.Provider value={value}>{children}</ShiftContext.Provider>
}
