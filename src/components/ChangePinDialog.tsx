import { useState, type FormEvent } from 'react'
import { useT } from '../i18n-context'
import { changeOwnPin } from '../lib/auth-api'
import { isValidPin, normalizePin } from '../lib/auth'
import { btnGhost, btnPrimary, fieldInput, fieldLabel, panel } from '../lib/ui'

type ChangePinDialogProps = {
  onClose: () => void
}

export function ChangePinDialog({ onClose }: ChangePinDialogProps) {
  const t = useT()
  const [currentPin, setCurrentPin] = useState('')
  const [newPin, setNewPin] = useState('')
  const [confirmPin, setConfirmPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    if (!isValidPin(currentPin)) {
      setError(`${t('changePin.current')} (${t('login.passwordHint')})`)
      return
    }
    if (!isValidPin(newPin)) {
      setError(`${t('changePin.next')}: ${t('login.passwordHint')}`)
      return
    }
    if (newPin !== confirmPin) {
      setError(t('changePin.repeat'))
      return
    }
    if (currentPin === newPin) {
      setError(`${t('changePin.next')} ≠ ${t('changePin.current')}`)
      return
    }
    setBusy(true)
    setError(null)
    void changeOwnPin(currentPin, newPin)
      .then(() => {
        setDone(true)
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : t('errors.wrongPassword'))
        setCurrentPin('')
      })
      .finally(() => setBusy(false))
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/45 p-4" role="dialog" aria-modal="true">
      <form className={panel('flex w-full max-w-[400px] flex-col gap-4 p-5')} onSubmit={submit}>
        <div>
          <h2 className="text-lg font-bold tracking-tight">{t('changePin.title')}</h2>
          <p className="mt-1 text-sm text-muted">{t('login.passwordHint')}</p>
        </div>

        {done ? (
          <>
            <p className="rounded-[10px] bg-brand-soft px-2.5 py-2 text-brand-dark" role="status">
              {t('changePin.updated')}
            </p>
            <button type="button" className={btnPrimary()} onClick={onClose}>
              {t('common.close')}
            </button>
          </>
        ) : (
          <>
            <label className={fieldLabel()}>
              {t('changePin.current')}
              <input
                type="password"
                autoComplete="current-password"
                value={currentPin}
                maxLength={32}
                autoFocus
                disabled={busy}
                onChange={(event) => setCurrentPin(normalizePin(event.target.value))}
                className={fieldInput()}
              />
            </label>

            <label className={fieldLabel()}>
              {t('changePin.next')}
              <input
                type="password"
                autoComplete="new-password"
                value={newPin}
                maxLength={32}
                disabled={busy}
                onChange={(event) => setNewPin(normalizePin(event.target.value))}
                className={fieldInput()}
              />
            </label>

            <label className={fieldLabel()}>
              {t('changePin.repeat')}
              <input
                type="password"
                autoComplete="new-password"
                value={confirmPin}
                maxLength={32}
                disabled={busy}
                onChange={(event) => setConfirmPin(normalizePin(event.target.value))}
                className={fieldInput()}
              />
            </label>

            {error && (
              <p className="rounded-[10px] bg-danger-soft px-2.5 py-2 text-danger" role="alert">
                {error}
              </p>
            )}

            <div className="flex gap-2">
              <button type="button" className={btnGhost('flex-1')} disabled={busy} onClick={onClose}>
                {t('common.cancel')}
              </button>
              <button type="submit" className={btnPrimary('flex-1')} disabled={busy}>
                {busy ? t('common.saving') : t('common.save')}
              </button>
            </div>
          </>
        )}
      </form>
    </div>
  )
}
