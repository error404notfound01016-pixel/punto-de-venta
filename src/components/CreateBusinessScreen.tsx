import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth-context'
import {
  isValidBusinessCode,
  isValidEmail,
  isValidPin,
  normalizeBusinessCodeInput,
  normalizeEmailInput,
  normalizePin,
} from '../lib/auth'
import { APP_NAME } from '../lib/brand'
import { btnGhost, btnPrimary, fieldInput, fieldLabel, panel } from '../lib/ui'
import { PoweredByNiva } from './PoweredByNiva'

type CreateBusinessScreenProps = {
  onCancel?: () => void
}

export function CreateBusinessScreen({ onCancel }: CreateBusinessScreenProps) {
  const { createBusiness, busy, error: authError } = useAuth()
  const [code, setCode] = useState('')
  const [businessName, setBusinessName] = useState('')
  const [adminName, setAdminName] = useState('')
  const [email, setEmail] = useState('')
  const [pin, setPin] = useState('')
  const [pinConfirm, setPinConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    const normalizedCode = normalizeBusinessCodeInput(code)
    if (!isValidBusinessCode(normalizedCode)) {
      setError('El código tiene que tener entre 3 y 16 letras o números')
      return
    }
    const trimmedBiz = businessName.trim()
    if (!trimmedBiz) {
      setError('Ingresá el nombre del negocio')
      return
    }
    const trimmedAdmin = adminName.trim()
    if (!trimmedAdmin) {
      setError('Ingresá tu nombre')
      return
    }
    const normalizedEmail = normalizeEmailInput(email)
    if (normalizedEmail && !isValidEmail(normalizedEmail)) {
      setError('Ingresá un email válido')
      return
    }
    if (!isValidPin(pin)) {
      setError('La contraseña tiene que tener entre 4 y 32 caracteres, sin espacios')
      return
    }
    if (pin !== pinConfirm) {
      setError('Las contraseñas no coinciden')
      return
    }
    setError(null)
    void createBusiness({
      code: normalizedCode,
      name: trimmedBiz,
      adminName: trimmedAdmin,
      pin,
      email: normalizedEmail || undefined,
    }).catch((err: unknown) => {
      setError(err instanceof Error ? err.message : 'No se pudo crear el negocio')
    })
  }

  return (
    <div className="grid min-h-dvh place-items-center bg-paper p-4">
      <PoweredByNiva />
      <form className={panel('flex w-full max-w-[440px] flex-col gap-4 p-6')} onSubmit={submit}>
        <div>
          <p className="font-display text-2xl font-bold tracking-tight text-brand">{APP_NAME}</p>
          <h1 className="mt-3 text-2xl font-bold tracking-tight">Crear negocio</h1>
          <p className="mt-1 text-sm text-muted">
            Elegí un código único, el nombre del local y el administrador con contraseña (4 a 32
            caracteres). El email es opcional y sirve para recuperarla.
          </p>
        </div>

        <label className={fieldLabel()}>
          Código
          <input
            value={code}
            onChange={(event) => setCode(normalizeBusinessCodeInput(event.target.value))}
            maxLength={16}
            autoFocus
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            className={fieldInput('tracking-[0.18em] uppercase')}
          />
        </label>

        <label className={fieldLabel()}>
          Nombre del negocio
          <input
            value={businessName}
            onChange={(event) => setBusinessName(event.target.value)}
            maxLength={80}
            className={fieldInput()}
          />
        </label>

        <label className={fieldLabel()}>
          Tu nombre (admin)
          <input
            value={adminName}
            onChange={(event) => setAdminName(event.target.value)}
            maxLength={60}
            className={fieldInput()}
          />
        </label>

        <label className={fieldLabel()}>
          Email (opcional)
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            inputMode="email"
            maxLength={160}
            placeholder="para recuperar la contraseña"
            className={fieldInput()}
          />
        </label>

        <label className={fieldLabel()}>
          Contraseña
          <input
            type="password"
            value={pin}
            onChange={(event) => setPin(normalizePin(event.target.value))}
            autoComplete="new-password"
            maxLength={32}
            className={fieldInput()}
          />
        </label>

        <label className={fieldLabel()}>
          Repetir contraseña
          <input
            type="password"
            value={pinConfirm}
            onChange={(event) => setPinConfirm(normalizePin(event.target.value))}
            autoComplete="new-password"
            maxLength={32}
            className={fieldInput()}
          />
        </label>

        {(error || authError) && (
          <p className="rounded-[10px] bg-danger-soft px-2.5 py-2 text-danger" role="alert">
            {error || authError}
          </p>
        )}

        <div className="flex gap-2">
          {onCancel && (
            <button type="button" className={btnGhost('flex-1')} disabled={busy} onClick={onCancel}>
              Volver
            </button>
          )}
          <button type="submit" className={btnPrimary('flex-1 min-h-12')} disabled={busy}>
            {busy ? 'Creando…' : 'Crear y entrar'}
          </button>
        </div>
      </form>
    </div>
  )
}
