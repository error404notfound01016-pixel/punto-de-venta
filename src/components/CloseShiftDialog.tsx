import { useId, useState, type FormEvent } from 'react'
import { formatMoney, formatDateTime } from '../lib/format'
import type { CashShift } from '../lib/shift'
import { useEscape, useScrollLock } from '../lib/useDialog'
import { btnGhost, btnPrimary, fieldInput, fieldLabel } from '../lib/ui'
import { useShift } from '../shift-context'

export function CloseShiftDialog({
  shift,
  onClose,
  onClosed,
}: {
  shift: CashShift
  onClose: () => void
  onClosed?: (closed: CashShift) => void
}) {
  const titleId = useId()
  const { close, busy } = useShift()
  const [raw, setRaw] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<CashShift | null>(null)

  useEscape(onClose)
  useScrollLock()

  const counted = raw.trim() === '' ? null : Number(raw.trim().replace(',', '.'))
  const previewDifference =
    counted != null && Number.isFinite(counted) ? counted - shift.expectedCash : null

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    const normalized = raw.trim().replace(',', '.')
    if (!/^\d+(\.\d{1,2})?$/.test(normalized)) {
      setError('Ingresá el efectivo contado. Por ejemplo 15400')
      return
    }
    setError(null)
    void close(Number(normalized), notes)
      .then((closed) => {
        setDone(closed)
        onClosed?.(closed)
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'No se pudo cerrar la caja')
      })
  }

  return (
    <div className="fixed inset-0 z-20 grid place-items-center bg-ink/50 p-4">
      <div
        className="max-h-[min(92vh,820px)] w-full max-w-[480px] overflow-auto rounded-2xl border border-line bg-card p-5 shadow-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        {done ? (
          <>
            <h2 id={titleId} className="text-xl font-bold tracking-tight">
              Caja cerrada
            </h2>
            <ShiftSummary shift={done} />
            <button type="button" className={btnPrimary('mt-4 min-h-12 w-full')} onClick={onClose}>
              Listo
            </button>
          </>
        ) : (
          <form onSubmit={submit}>
            <h2 id={titleId} className="text-xl font-bold tracking-tight">
              Cerrar caja
            </h2>
            <p className="mt-1 text-sm text-muted">
              Contá el efectivo del cajón y comparalo con lo esperado del turno.
            </p>

            <ShiftSummary shift={shift} className="mt-4" />

            <label className={fieldLabel('mt-4')}>
              Efectivo contado
              <input
                value={raw}
                onChange={(event) => setRaw(event.target.value)}
                inputMode="decimal"
                autoFocus
                className={fieldInput()}
                placeholder={String(Math.round(shift.expectedCash))}
              />
            </label>
            {previewDifference != null && Number.isFinite(previewDifference) && (
              <p
                className={
                  previewDifference === 0
                    ? 'mt-1 text-sm text-brand-dark'
                    : previewDifference > 0
                      ? 'mt-1 text-sm text-brand-dark'
                      : 'mt-1 text-sm text-danger'
                }
              >
                Diferencia estimada:{' '}
                {previewDifference === 0
                  ? 'cuadró'
                  : `${previewDifference > 0 ? '+' : ''}${formatMoney(previewDifference)}`}
              </p>
            )}

            <label className={fieldLabel('mt-3')}>
              Nota (opcional)
              <input
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                maxLength={160}
                className={fieldInput()}
                placeholder="Ej: faltante por vuelto mal dado"
              />
            </label>

            {error && (
              <p className="mt-3 rounded-[10px] bg-danger-soft px-2.5 py-2 text-danger" role="alert">
                {error}
              </p>
            )}

            <div className="mt-4 flex gap-2">
              <button type="button" className={btnGhost()} disabled={busy} onClick={onClose}>
                Cancelar
              </button>
              <button type="submit" className={btnPrimary('min-h-12 flex-1')} disabled={busy}>
                {busy ? 'Cerrando…' : 'Cerrar caja'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}

export function ShiftSummary({ shift, className }: { shift: CashShift; className?: string }) {
  const difference = shift.cashDifference
  return (
    <div className={className ?? ''}>
      <dl className="grid grid-cols-2 gap-2 rounded-2xl border border-line bg-paper p-3 text-sm">
        <div>
          <dt className="text-muted">Apertura</dt>
          <dd className="font-semibold">{formatDateTime(shift.openedAt)}</dd>
          <dd className="text-xs text-muted">{shift.openedBy.name}</dd>
        </div>
        <div>
          <dt className="text-muted">Efectivo inicial</dt>
          <dd className="font-semibold tabular-nums">{formatMoney(shift.openingCash)}</dd>
        </div>
        <div>
          <dt className="text-muted">Ventas</dt>
          <dd className="font-semibold tabular-nums">
            {shift.totals.salesCount} · {formatMoney(shift.totals.salesTotal)}
          </dd>
        </div>
        <div>
          <dt className="text-muted">Solo efectivo</dt>
          <dd className="font-semibold tabular-nums">{formatMoney(shift.totals.efectivo)}</dd>
        </div>
        <div>
          <dt className="text-muted">Débito</dt>
          <dd className="tabular-nums">{formatMoney(shift.totals.debito)}</dd>
        </div>
        <div>
          <dt className="text-muted">Crédito</dt>
          <dd className="tabular-nums">{formatMoney(shift.totals.credito)}</dd>
        </div>
        <div>
          <dt className="text-muted">Transferencia</dt>
          <dd className="tabular-nums">{formatMoney(shift.totals.transferencia)}</dd>
        </div>
        <div>
          <dt className="text-muted">Efectivo esperado</dt>
          <dd className="font-semibold tabular-nums">{formatMoney(shift.expectedCash)}</dd>
        </div>
        {shift.status === 'closed' && shift.closingCash != null && (
          <>
            <div>
              <dt className="text-muted">Efectivo contado</dt>
              <dd className="font-semibold tabular-nums">{formatMoney(shift.closingCash)}</dd>
            </div>
            <div>
              <dt className="text-muted">Diferencia</dt>
              <dd
                className={
                  difference === 0
                    ? 'font-semibold text-brand-dark'
                    : (difference ?? 0) > 0
                      ? 'font-semibold text-brand-dark'
                      : 'font-semibold text-danger'
                }
              >
                {difference == null
                  ? '—'
                  : difference === 0
                    ? 'Cuadró'
                    : `${difference > 0 ? '+' : ''}${formatMoney(difference)}`}
              </dd>
            </div>
          </>
        )}
      </dl>
      {shift.notes && <p className="mt-2 text-sm text-muted">Nota: {shift.notes}</p>}
    </div>
  )
}
