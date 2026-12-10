import { useState, type FormEvent } from 'react'
import { changeOwnPin } from '../lib/auth-api'
import { isValidPin, normalizePin } from '../lib/auth'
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
      setError('Ingresá tu PIN actual (4 a 6 dígitos)')
      return
    }
    if (!isValidPin(newPin)) {
      setError('El PIN nuevo tiene que tener entre 4 y 6 dígitos')
      return
    }
    if (newPin !== confirmPin) {
      setError('Los PIN nuevos no coinciden')
      return
    }
    if (currentPin === newPin) {
      setError('El PIN nuevo tiene que ser distinto al actual')
      return
    }
    setBusy(true)
    setError(null)
    void changeOwnPin(currentPin, newPin)
      .then(() => {
        setDone(true)
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'No se pudo cambiar el PIN')
        setCurrentPin('')
      })
      .finally(() => setBusy(false))
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/45 p-4" role="dialog" aria-modal="true">
      <form className={panel('flex w-full max-w-[400px] flex-col gap-4 p-5')} onSubmit={submit}>
        <div>
          <h2 className="text-lg font-bold tracking-tight">Cambiar mi PIN</h2>
          <p className="mt-1 text-sm text-muted">
            Necesitás el PIN actual. El nuevo queda activo de inmediato en esta sesión.
          </p>
        </div>

        {done ? (
          <>
            <p className="rounded-[10px] bg-brand-soft px-2.5 py-2 text-brand-dark" role="status">
              PIN actualizado.
            </p>
            <button type="button" className={btnPrimary()} onClick={onClose}>
              Cerrar
            </button>
          </>
        ) : (
          <>
            <label className={fieldLabel()}>
              PIN actual
              <input
                type="password"
                inputMode="numeric"
                autoComplete="current-password"
                value={currentPin}
                maxLength={6}
                autoFocus
                disabled={busy}
                onChange={(event) => setCurrentPin(normalizePin(event.target.value))}
                className={fieldInput('tracking-[0.3em]')}
              />
            </label>

            <label className={fieldLabel()}>
              PIN nuevo
              <input
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                value={newPin}
                maxLength={6}
                disabled={busy}
                onChange={(event) => setNewPin(normalizePin(event.target.value))}
                className={fieldInput('tracking-[0.3em]')}
              />
            </label>

            <label className={fieldLabel()}>
              Repetir PIN nuevo
              <input
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                value={confirmPin}
                maxLength={6}
                disabled={busy}
                onChange={(event) => setConfirmPin(normalizePin(event.target.value))}
                className={fieldInput('tracking-[0.3em]')}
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
                {busy ? 'Guardando…' : 'Guardar PIN'}
              </button>
            </div>
          </>
        )}
      </form>
    </div>
  )
}
