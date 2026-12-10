import { useId, useState, type FormEvent } from 'react'
import { formatMoney, ticketNumber } from '../lib/format'
import { useEscape, useScrollLock } from '../lib/useDialog'
import { btnDanger, btnGhost, fieldInput, fieldLabel } from '../lib/ui'
import { useStore } from '../store-context'
import type { Sale } from '../types'

export function VoidSaleDialog({
  sale,
  onClose,
  onVoided,
}: {
  sale: Sale
  onClose: () => void
  onVoided?: () => void
}) {
  const titleId = useId()
  const { voidSale, busy } = useStore()
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEscape(onClose)
  useScrollLock()

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    const trimmed = reason.trim()
    if (trimmed.length < 3) {
      setError('Ingresá un motivo de al menos 3 caracteres')
      return
    }
    setError(null)
    void voidSale(sale.id, trimmed).then((message) => {
      if (message) {
        setError(message)
        return
      }
      onVoided?.()
      onClose()
    })
  }

  return (
    <div className="fixed inset-0 z-30 grid place-items-center bg-ink/50 p-4">
      <form
        className="w-full max-w-[440px] rounded-2xl border border-line bg-card p-5 shadow-panel"
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <h2 id={titleId} className="text-xl font-bold tracking-tight">
          Anular ticket {ticketNumber(sale.number)}
        </h2>
        <p className="mt-1 text-sm text-muted">
          Se devuelve el stock al catálogo y el ticket deja de contar en el día y en el turno. Total:{' '}
          <strong className="text-ink">{formatMoney(sale.total)}</strong>
        </p>

        <label className={fieldLabel('mt-4')}>
          Motivo
          <input
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={200}
            autoFocus
            className={fieldInput()}
            placeholder="Ej: cobro duplicado / cliente devolvió"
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
          <button type="submit" className={btnDanger('min-h-12 flex-1 border border-danger/30')} disabled={busy}>
            {busy ? 'Anulando…' : 'Anular y devolver stock'}
          </button>
        </div>
      </form>
    </div>
  )
}
