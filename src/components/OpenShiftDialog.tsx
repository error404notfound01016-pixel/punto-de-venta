import { useId, useState, type FormEvent } from 'react'
import { useT } from '../i18n-context'
import { formatMoney } from '../lib/format'
import { useEscape, useScrollLock } from '../lib/useDialog'
import { btnGhost, btnPrimary, fieldInput, fieldLabel } from '../lib/ui'
import { useShift } from '../shift-context'

export function OpenShiftDialog({ onClose }: { onClose?: () => void }) {
  const t = useT()
  const titleId = useId()
  const { open, busy, error: shiftError } = useShift()
  const [raw, setRaw] = useState('0')
  const [error, setError] = useState<string | null>(null)

  useEscape(() => onClose?.())
  useScrollLock()

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    const normalized = raw.trim().replace(',', '.')
    if (!/^\d+(\.\d{1,2})?$/.test(normalized)) {
      setError(t('openShift.invalidAmount'))
      return
    }
    const amount = Number(normalized)
    setError(null)
    void open(amount)
      .then(() => onClose?.())
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : t('openShift.openFailed'))
      })
  }

  return (
    <div className="fixed inset-0 z-20 grid place-items-center bg-ink/50 p-4">
      <form
        className="w-full max-w-[420px] rounded-2xl border border-line bg-card p-5 shadow-panel"
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <h2 id={titleId} className="text-xl font-bold tracking-tight">
          {t('openShift.title')}
        </h2>
        <p className="mt-1 text-sm text-muted">{t('openShift.help')}</p>

        <label className={fieldLabel('mt-4')}>
          {t('openShift.cashStart')}
          <input
            value={raw}
            onChange={(event) => setRaw(event.target.value)}
            inputMode="decimal"
            autoFocus
            className={fieldInput()}
            placeholder="0"
          />
        </label>
        <p className="mt-1 text-xs text-muted">
          {t('common.previewLabel')} {formatMoney(Number(raw.replace(',', '.')) || 0)}
        </p>

        {(error || shiftError) && (
          <p className="mt-3 rounded-[10px] bg-danger-soft px-2.5 py-2 text-danger" role="alert">
            {error || shiftError}
          </p>
        )}

        <div className="mt-4 flex gap-2">
          {onClose && (
            <button type="button" className={btnGhost()} disabled={busy} onClick={onClose}>
              {t('common.notNow')}
            </button>
          )}
          <button type="submit" className={btnPrimary('min-h-12 flex-1')} disabled={busy}>
            {busy ? t('openShift.opening') : t('openShift.title')}
          </button>
        </div>
      </form>
    </div>
  )
}
