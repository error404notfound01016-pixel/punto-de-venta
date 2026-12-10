import { useState } from 'react'
import { createMercadoPagoCheckout, formatProPriceLabel } from '../lib/billing'
import { btnGhost, btnPrimary, panel } from '../lib/ui'
import { useEntitlements } from '../use-entitlements'

type SubscribeDialogProps = {
  onClose: () => void
}

export function SubscribeDialog({ onClose }: SubscribeDialogProps) {
  const entitlements = useEntitlements()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)

  const startCheckout = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    setInfo(null)
    try {
      const result = await createMercadoPagoCheckout()
      if (!result.ok) {
        setError(result.error)
        return
      }
      if (result.alreadyActive) {
        setInfo(result.message)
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
      <div className={panel('flex w-full max-w-[420px] flex-col gap-4 p-5')}>
        <div>
          <h2 className="text-lg font-bold tracking-tight">Pasá a Pro</h2>
          <p className="mt-1 text-sm text-muted">
            {entitlements.isTrial && entitlements.trialDaysLeft != null
              ? entitlements.trialDaysLeft === 0
                ? 'Tu prueba termina hoy. Suscribite para no perder inventario, auditoría y exportes.'
                : `Te quedan ${entitlements.trialDaysLeft} día${entitlements.trialDaysLeft === 1 ? '' : 's'} de prueba.`
              : 'Durante la prueba tenés Pro completo. Suscribite para no perder el acceso al vencer.'}
          </p>
        </div>

        <ul className="rounded-2xl border border-line bg-paper px-3.5 py-3 text-sm text-ink">
          <li className="py-1">Usuarios ilimitados</li>
          <li className="border-t border-line py-1">Inventario físico</li>
          <li className="border-t border-line py-1">Auditoría</li>
          <li className="border-t border-line py-1">Exportes CSV / Excel / PDF</li>
        </ul>

        <p className="text-sm text-muted">
          <strong className="text-ink">Pro</strong> · {formatProPriceLabel()}
        </p>

        {error && (
          <p className="rounded-[10px] bg-amber-soft px-2.5 py-2 text-sm text-amber" role="alert">
            {error}
          </p>
        )}
        {info && (
          <p className="rounded-[10px] bg-brand-soft px-2.5 py-2 text-sm text-brand-dark" role="status">
            {info}
          </p>
        )}

        <div className="flex gap-2">
          <button type="button" className={btnGhost('flex-1')} disabled={busy} onClick={onClose}>
            {info ? 'Cerrar' : 'Ahora no'}
          </button>
          {!info && (
            <button
              type="button"
              className={btnPrimary('flex-1')}
              disabled={busy}
              onClick={() => void startCheckout()}
            >
              {busy ? 'Redirigiendo…' : 'Pagar con Mercado Pago'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
