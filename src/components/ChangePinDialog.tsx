import { useState, type FormEvent } from 'react'
import { changeOwnPin } from '../lib/auth-api'
import { isValidPin, normalizePin, PASSWORD_HINT } from '../lib/auth'
import { btnGhost, btnPrimary, fieldInput, fieldLabel, panel } from '../lib/ui'

type ChangePinDialogProps = {
  onClose: () => void
}

export function ChangePinDialog({ onClose }: ChangePinDialogProps) {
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
      setError(`Ingresá tu contraseña actual (${PASSWORD_HINT.toLowerCase()})`)
      return
    }
    if (!isValidPin(newPin)) {
      setError(`La contraseña nueva: ${PASSWORD_HINT.toLowerCase()}`)
      return
    }
    if (newPin !== confirmPin) {
      setError('Las contraseñas nuevas no coinciden')
      return
    }
    if (currentPin === newPin) {
      setError('La contraseña nueva tiene que ser distinta a la actual')
      return
    }
    setBusy(true)
    setError(null)
    void changeOwnPin(currentPin, newPin)
      .then(() => {
        setDone(true)
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'No se pudo cambiar la contraseña')
        setCurrentPin('')
      })
      .finally(() => setBusy(false))
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/45 p-4" role="dialog" aria-modal="true">
      <form className={panel('flex w-full max-w-[400px] flex-col gap-4 p-5')} onSubmit={submit}>
        <div>
          <h2 className="text-lg font-bold tracking-tight">Cambiar mi contraseña</h2>
          <p className="mt-1 text-sm text-muted">
            Necesitás la contraseña actual. La nueva queda activa de inmediato en esta sesión.
          </p>
        </div>

        {done ? (
          <>
            <p className="rounded-[10px] bg-brand-soft px-2.5 py-2 text-brand-dark" role="status">
              Contraseña actualizada.
            </p>
            <button type="button" className={btnPrimary()} onClick={onClose}>
              Cerrar
            </button>
          </>
        ) : (
          <>
            <label className={fieldLabel()}>
              Contraseña actual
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
              Contraseña nueva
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
              Repetir contraseña nueva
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
                Cancelar
              </button>
              <button type="submit" className={btnPrimary('flex-1')} disabled={busy}>
                {busy ? 'Guardando…' : 'Guardar'}
              </button>
            </div>
          </>
        )}
      </form>
    </div>
  )
}
