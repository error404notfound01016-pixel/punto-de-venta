import { useState } from 'react'
import { btnGhost, btnPrimary, panel } from '../lib/ui'
import { useEntitlements } from '../use-entitlements'

type SubscribeDialogProps = {
  onClose: () => void
}

export function SubscribeDialog({ onClose }: SubscribeDialogProps) {
  const entitlements = useEntitlements()
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)

  const mockSubscribe = () => {
    if (busy) return
    setBusy(true)
    window.setTimeout(() => {
      setBusy(false)
      setDone(true)
    }, 900)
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
              : 'En Free tenés lo esencial. Pro desbloquea el resto del local.'}
          </p>
        </div>

        {done ? (
          <>
            <p className="rounded-[10px] bg-brand-soft px-2.5 py-2 text-sm text-brand-dark" role="status">
              Suscripción mockeada. Cuando esté Mercado Pago, acá se confirma el pago real.
            </p>
            <button type="button" className={btnPrimary()} onClick={onClose}>
              Entendido
            </button>
          </>
        ) : (
          <>
            <ul className="rounded-2xl border border-line bg-paper px-3.5 py-3 text-sm text-ink">
              <li className="py-1">Usuarios ilimitados</li>
              <li className="border-t border-line py-1">Inventario físico</li>
              <li className="border-t border-line py-1">Auditoría</li>
              <li className="border-t border-line py-1">Exportes CSV / Excel / PDF</li>
            </ul>

            <p className="text-sm text-muted">
              <strong className="text-ink">Pro</strong> · mock $9.990 / mes
            </p>

            <div className="flex gap-2">
              <button type="button" className={btnGhost('flex-1')} disabled={busy} onClick={onClose}>
                Ahora no
              </button>
              <button
                type="button"
                className={btnPrimary('flex-1')}
                disabled={busy}
                onClick={mockSubscribe}
              >
                {busy ? 'Procesando…' : 'Suscribirme'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
