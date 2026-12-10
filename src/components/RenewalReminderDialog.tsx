import { useState } from 'react'
import { createMercadoPagoCheckout, formatProPriceLabel } from '../lib/billing'
import { subscriptionReminderMessage } from '../lib/entitlements'
import { btnGhost, btnPrimary, panel } from '../lib/ui'

type RenewalReminderDialogProps = {
  daysLeft: number
  /** When true, app is locked: only Renovar or Cerrar sesión. */
  locked?: boolean
  onClose: () => void
  onRenew: () => void
  onLogout?: () => void
}

export function RenewalReminderDialog({
  daysLeft,
  locked = false,
  onClose,
  onRenew,
  onLogout,
}: RenewalReminderDialogProps) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const startRenew = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const result = await createMercadoPagoCheckout()
      if (!result.ok) {
        setError(result.error)
        return
      }
      if (result.alreadyActive) {
        onRenew()
        if (!locked) onClose()
        return
      }
      window.location.assign(result.checkoutUrl)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo iniciar el pago')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/45 p-4" role="dialog" aria-modal="true">
      <div className={panel('flex w-full max-w-[400px] flex-col gap-4 p-5')}>
        <div>
          <h2 className="text-lg font-bold tracking-tight">
            {locked ? 'Suscripción vencida' : 'Renovación Pro'}
          </h2>
          <p className="mt-1 text-sm text-muted">{subscriptionReminderMessage(daysLeft)}</p>
        </div>

        <p className="text-sm text-muted">
          {locked
            ? 'Para seguir usando el local tenés que renovar Pro. Mientras tanto no podés operar.'
            : 'Renová ahora para no perder inventario, auditoría, exportes y usuarios ilimitados.'}
        </p>
        <p className="text-sm text-muted">
          <strong className="text-ink">Pro</strong> · {formatProPriceLabel()}
        </p>

        {error && (
          <p className="rounded-[10px] bg-amber-soft px-2.5 py-2 text-sm text-amber" role="alert">
            {error}
          </p>
        )}

        <div className="flex gap-2">
          {locked ? (
            <button
              type="button"
              className={btnGhost('flex-1')}
              disabled={busy}
              onClick={() => onLogout?.()}
            >
              Cerrar sesión
            </button>
          ) : (
            <button type="button" className={btnGhost('flex-1')} disabled={busy} onClick={onClose}>
              Más tarde
            </button>
          )}
          <button
            type="button"
            className={btnPrimary('flex-1')}
            disabled={busy}
            onClick={() => void startRenew()}
          >
            {busy ? 'Redirigiendo…' : 'Renovar con Mercado Pago'}
          </button>
        </div>
      </div>
    </div>
  )
}
