import { useCallback, useEffect, useState } from 'react'
import { CloseShiftDialog, ShiftSummary } from './CloseShiftDialog'
import { OpenShiftDialog } from './OpenShiftDialog'
import { formatDateTime, formatMoney } from '../lib/format'
import { listShifts } from '../lib/shift-api'
import type { CashShift } from '../lib/shift'
import { btnGhost, btnPrimary, panel } from '../lib/ui'
import { useShift } from '../shift-context'
import { cn } from '../lib/cn'

export function ShiftsView() {
  const { current, isOpen, busy, refresh, status, error: shiftError } = useShift()
  const [rows, setRows] = useState<CashShift[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<CashShift | null>(null)
  const [opening, setOpening] = useState(false)
  const [closing, setClosing] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      await refresh()
      setRows(await listShifts(40))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron cargar los cierres')
    } finally {
      setLoading(false)
    }
  }, [refresh])

  useEffect(() => {
    void load()
  }, [load])

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Caja / turnos</h1>
          <p className="max-w-[52ch] text-sm text-muted">
            Abrí el turno con el efectivo inicial, cobrá, y al cerrar contá el cajón.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btnGhost()} disabled={loading || busy} onClick={() => void load()}>
            Actualizar
          </button>
          {isOpen ? (
            <button type="button" className={btnPrimary()} disabled={busy} onClick={() => setClosing(true)}>
              Cerrar caja
            </button>
          ) : (
            <button type="button" className={btnPrimary()} disabled={busy} onClick={() => setOpening(true)}>
              Abrir caja
            </button>
          )}
        </div>
      </div>

      <div className={panel('p-4')}>
        {status === 'loading' || loading ? (
          <p className="text-sm text-muted">Cargando turno…</p>
        ) : isOpen && current ? (
          <div>
            <p className="text-sm font-semibold text-brand-dark">Caja abierta</p>
            <ShiftSummary shift={current} className="mt-3" />
          </div>
        ) : (
          <p className="text-sm text-muted">No hay caja abierta. Abrila para poder cobrar ventas.</p>
        )}
      </div>

      {(error || shiftError) && (
        <p className="rounded-[10px] bg-danger-soft px-2.5 py-2 text-danger" role="alert">
          {error || shiftError}
        </p>
      )}

      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-auto">
        <h2 className="text-sm font-semibold text-muted">Historial</h2>
        {rows.length === 0 ? (
          <p className="px-1 text-sm text-muted">Todavía no hay turnos cerrados ni abiertos en el historial.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {rows.map((shift) => {
              const active = selected?.id === shift.id
              return (
                <li key={shift.id}>
                  <button
                    type="button"
                    onClick={() => setSelected((currentSelected) => (currentSelected?.id === shift.id ? null : shift))}
                    className={cn(
                      'flex w-full flex-col gap-1 rounded-2xl border px-3.5 py-3 text-left',
                      active ? 'border-brand bg-brand-soft' : 'border-line bg-card hover:border-brand',
                    )}
                  >
                    <span className="flex flex-wrap items-center justify-between gap-2">
                      <strong>
                        {shift.status === 'open' ? 'Abierto' : 'Cerrado'} · {formatDateTime(shift.openedAt)}
                      </strong>
                      <span className="text-sm font-bold tabular-nums">
                        {formatMoney(shift.totals.salesTotal)}
                      </span>
                    </span>
                    <span className="text-xs text-muted">
                      {shift.openedBy.name}
                      {shift.status === 'closed' && shift.cashDifference != null
                        ? ` · diferencia ${
                            shift.cashDifference === 0
                              ? 'cuadró'
                              : `${shift.cashDifference > 0 ? '+' : ''}${formatMoney(shift.cashDifference)}`
                          }`
                        : ''}
                    </span>
                  </button>
                  {active && <ShiftSummary shift={shift} className="mt-2 px-1" />}
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {opening && <OpenShiftDialog onClose={() => setOpening(false)} />}
      {closing && current && (
        <CloseShiftDialog
          shift={current}
          onClose={() => {
            setClosing(false)
            void load()
          }}
          onClosed={() => {
            void load()
          }}
        />
      )}
    </div>
  )
}
