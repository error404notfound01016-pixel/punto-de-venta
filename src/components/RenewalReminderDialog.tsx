import { useState } from 'react'
import { useT } from '../i18n-context'
import { createMercadoPagoCheckout, formatProPriceLabel } from '../lib/billing'
import { btnGhost, btnPrimary, panel } from '../lib/ui'

type RenewalReminderDialogProps = {
  daysLeft: number
  kind?: 'trial' | 'subscription'
  /** When true, app is locked: only Renovar or Cerrar sesión. */
  locked?: boolean
  onClose: () => void
  onRenew: () => void
  onLogout?: () => void
}

function reminderMessage(
  t: (key: string, params?: Record<string, string | number>) => string,
  daysLeft: number,
  kind: 'trial' | 'subscription',
): string {
  if (kind === 'trial') {
    if (daysLeft < 0) return t('billing.trialEndsToday')
    if (daysLeft === 0) return t('billing.trialEnds0')
    if (daysLeft === 1) return t('billing.trialEnds1')
    return t('billing.trialEndsN', { n: daysLeft })
  }
  if (daysLeft < 0) return t('billing.subEndsPast')
  if (daysLeft === 0) return t('billing.subEnds0')
  if (daysLeft === 1) return t('billing.subEnds1')
  return t('billing.subEndsN', { n: daysLeft })
}

export function RenewalReminderDialog({
  daysLeft,
  kind = 'subscription',
  locked = false,
  onClose,
  onRenew,
  onLogout,
}: RenewalReminderDialogProps) {
  const t = useT()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const isTrial = kind === 'trial'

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
      setError(err instanceof Error ? err.message : t('billing.payMp'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/45 p-4" role="dialog" aria-modal="true">
      <div className={panel('flex w-full max-w-[400px] flex-col gap-4 p-5')}>
        <div>
          <h2 className="text-lg font-bold tracking-tight">
            {locked
              ? isTrial
                ? t('billing.trialEnded')
                : t('billing.subExpired')
              : isTrial
                ? t('billing.trialEnding')
                : t('billing.renewPro')}
          </h2>
          <p className="mt-1 text-sm text-muted">{reminderMessage(t, daysLeft, kind)}</p>
        </div>

        <p className="text-sm text-muted">
          {locked ? t('billing.lockedHelp') : isTrial ? t('billing.trialSoonHelp') : t('billing.renewHelp')}
        </p>
        <p className="text-sm text-muted">
          <strong className="text-ink">Pro</strong> · {formatProPriceLabel(t)}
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
              {t('billing.logout')}
            </button>
          ) : (
            <button type="button" className={btnGhost('flex-1')} disabled={busy} onClick={onClose}>
              {t('common.later')}
            </button>
          )}
          <button
            type="button"
            className={btnPrimary('flex-1')}
            disabled={busy}
            onClick={() => void startRenew()}
          >
            {busy
              ? t('billing.redirecting')
              : locked || isTrial
                ? t('billing.subscribeMp')
                : t('billing.renewMp')}
          </button>
        </div>
      </div>
    </div>
  )
}
