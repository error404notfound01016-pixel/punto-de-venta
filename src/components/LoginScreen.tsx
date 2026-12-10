import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useAuth } from '../auth-context'
import {
  isValidBusinessCode,
  loadRememberedBusinessCode,
  normalizeBusinessCodeInput,
  normalizePin,
  rememberBusinessCode,
  roleLabel,
  type BusinessInfo,
  type StaffUser,
} from '../lib/auth'
import { listStaffForLogin, requestStaffPinReset, resolveBusiness } from '../lib/auth-api'
import { btnGhost, btnPrimary, chip, fieldInput, fieldLabel, panel } from '../lib/ui'
import { CreateBusinessScreen } from './CreateBusinessScreen'

const PAD = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'] as const

type Step = 'code' | 'user' | 'pin' | 'create'

export function LoginScreen() {
  const { login, busy, error: authError, refresh } = useAuth()
  const [step, setStep] = useState<Step>('code')
  const [codeInput, setCodeInput] = useState(() => loadRememberedBusinessCode())
  const [business, setBusiness] = useState<BusinessInfo | null>(null)
  const [staffList, setStaffList] = useState<StaffUser[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [pin, setPin] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [loadingList, setLoadingList] = useState(false)
  const [resettingPin, setResettingPin] = useState(false)
  const pinRef = useRef<HTMLInputElement>(null)
  const pinRefValue = useRef(pin)
  pinRefValue.current = pin

  useEffect(() => {
    if (step !== 'pin' || loadingList || !selectedId) return
    pinRef.current?.focus()
  }, [step, loadingList, selectedId])

  if (step === 'create') {
    return (
      <CreateBusinessScreen
        onCancel={() => {
          setStep('code')
          setError(null)
          setInfo(null)
        }}
      />
    )
  }

  const admins = staffList.filter((item) => item.role === 'admin')
  const selected = staffList.find((item) => item.id === selectedId) ?? null
  const selectedIsAdmin = selected?.role === 'admin'

  const submitCode = async (event?: FormEvent) => {
    event?.preventDefault()
    if (busy || loadingList) return
    const code = normalizeBusinessCodeInput(codeInput)
    if (!isValidBusinessCode(code)) {
      setError('El código tiene que tener entre 3 y 16 letras o números')
      return
    }
    setError(null)
    setInfo(null)
    setLoadingList(true)
    try {
      const resolved = await resolveBusiness(code)
      if (!resolved) {
        setError('No encontramos un negocio con ese código')
        setLoadingList(false)
        return
      }
      const list = await listStaffForLogin(resolved.code)
      rememberBusinessCode(resolved.code)
      setBusiness(resolved)
      setStaffList(list)
      setSelectedId(list[0]?.id ?? null)
      setPin('')
      setStep('user')
      if (list.length === 0) {
        setError('Este negocio no tiene usuarios activos')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo validar el código')
    } finally {
      setLoadingList(false)
    }
  }

  const sendPinReset = async (staffId: string, businessCode: string) => {
    if (resettingPin || busy) return
    setError(null)
    setInfo(null)
    setResettingPin(true)
    try {
      const result = await requestStaffPinReset({ businessCode, staffId })
      setInfo(`Te enviamos un PIN nuevo a ${result.sentTo}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo enviar el PIN')
    } finally {
      setResettingPin(false)
    }
  }

  const forgotPinFromCode = async () => {
    if (busy || loadingList || resettingPin) return
    const code = normalizeBusinessCodeInput(codeInput)
    if (!isValidBusinessCode(code)) {
      setError('Ingresá el código del negocio para recuperar el PIN')
      return
    }
    setError(null)
    setInfo(null)
    setLoadingList(true)
    try {
      const resolved = await resolveBusiness(code)
      if (!resolved) {
        setError('No encontramos un negocio con ese código')
        return
      }
      const list = await listStaffForLogin(resolved.code)
      rememberBusinessCode(resolved.code)
      setBusiness(resolved)
      setStaffList(list)
      const adminList = list.filter((item) => item.role === 'admin')
      if (adminList.length === 0) {
        setError('Este negocio no tiene un administrador activo')
        setStep('user')
        return
      }
      if (adminList.length === 1) {
        setSelectedId(adminList[0].id)
        setStep('pin')
        setLoadingList(false)
        await sendPinReset(adminList[0].id, resolved.code)
        return
      }
      setSelectedId(adminList[0]?.id ?? null)
      setStep('user')
      setInfo('Elegí el administrador y tocá “Olvidé mi PIN” para enviarte un PIN nuevo.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo recuperar el PIN')
    } finally {
      setLoadingList(false)
    }
  }

  const forgotPinForSelected = async () => {
    if (!business) return
    const target = selected?.role === 'admin' ? selected : admins[0]
    if (!target) {
      setError('Elegí un administrador para recuperar el PIN')
      return
    }
    if (selected?.id !== target.id) {
      setSelectedId(target.id)
      setStep('pin')
    }
    const confirmed = window.confirm(
      'Te vamos a enviar un PIN nuevo al email del administrador. El PIN actual deja de servir. ¿Continuar?',
    )
    if (!confirmed) return
    await sendPinReset(target.id, business.code)
  }

  const submitPin = async (nextPin = pinRefValue.current) => {
    if (!selected) {
      setError('Elegí un usuario')
      return
    }
    if (nextPin.length < 4) {
      setError('El PIN tiene que tener entre 4 y 6 dígitos')
      return
    }
    setError(null)
    setInfo(null)
    try {
      await login(selected.id, nextPin)
    } catch (err) {
      setPin('')
      setError(err instanceof Error ? err.message : 'No se pudo iniciar sesión')
      window.requestAnimationFrame(() => pinRef.current?.focus())
    }
  }

  const applyPin = (next: string) => {
    const normalized = normalizePin(next)
    setError(null)
    setPin(normalized)
    if (normalized.length === 6) {
      window.setTimeout(() => {
        void submitPin(normalized)
      }, 0)
    }
  }

  const pushDigit = (digit: string) => {
    applyPin(pin + digit)
    pinRef.current?.focus()
  }

  const goBackToCode = () => {
    setStep('code')
    setBusiness(null)
    setStaffList([])
    setSelectedId(null)
    setPin('')
    setError(null)
    setInfo(null)
  }

  if (step === 'code') {
    return (
      <div className="grid min-h-dvh place-items-center bg-paper p-4">
        <form className={panel('flex w-full max-w-[440px] flex-col gap-4 p-6')} onSubmit={(e) => void submitCode(e)}>
          <div>
            <p className="text-xs font-bold tracking-[0.12em] text-muted uppercase">Punto de venta</p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight">Código del negocio</h1>
            <p className="mt-1 text-sm text-muted">Ingresá el código de tu local para ver los usuarios.</p>
          </div>

          <label className={fieldLabel()}>
            Código
            <input
              value={codeInput}
              onChange={(event) => setCodeInput(normalizeBusinessCodeInput(event.target.value))}
              autoFocus
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              maxLength={16}
              className={fieldInput('tracking-[0.18em] uppercase')}
              aria-label="Código del negocio"
            />
          </label>

          {info && (
            <p className="rounded-[10px] bg-brand/10 px-2.5 py-2 text-ink" role="status">
              {info}
            </p>
          )}

          {(error || authError) && (
            <p className="rounded-[10px] bg-danger-soft px-2.5 py-2 text-danger" role="alert">
              {error || authError}
            </p>
          )}

          <button type="submit" className={btnPrimary('min-h-12')} disabled={busy || loadingList || codeInput.length < 3}>
            {loadingList ? 'Buscando…' : 'Continuar'}
          </button>

          <button
            type="button"
            className={btnGhost()}
            disabled={busy || loadingList || resettingPin || codeInput.length < 3}
            onClick={() => void forgotPinFromCode()}
          >
            {resettingPin ? 'Enviando PIN…' : 'Olvidé mi PIN'}
          </button>

          <button
            type="button"
            className={btnGhost()}
            disabled={busy || loadingList}
            onClick={() => {
              setError(null)
              setInfo(null)
              setStep('create')
            }}
          >
            Crear negocio nuevo
          </button>
        </form>
      </div>
    )
  }

  return (
    <div className="grid min-h-dvh place-items-center bg-paper p-4">
      <div className={panel('flex w-full max-w-[440px] flex-col gap-4 p-6')}>
        <div>
          <p className="text-xs font-bold tracking-[0.12em] text-muted uppercase">
            {business?.code ?? 'Negocio'}
            {business?.name ? ` · ${business.name}` : ''}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">
            {step === 'pin' ? 'Ingresar PIN' : 'Elegí tu usuario'}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {step === 'pin'
              ? 'Ingresá el PIN con el teclado o los botones.'
              : 'Después vas a ingresar tu PIN.'}
          </p>
        </div>

        {loadingList ? (
          <p className="text-sm text-muted">Cargando usuarios…</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {staffList.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={item.id === selectedId}
                className={chip(item.id === selectedId)}
                onClick={() => {
                  setSelectedId(item.id)
                  setPin('')
                  setError(null)
                  setInfo(null)
                  setStep('pin')
                  window.requestAnimationFrame(() => pinRef.current?.focus())
                }}
              >
                <span className="block">{item.name}</span>
                <span className="mt-0.5 block text-[11px] opacity-70">{roleLabel(item.role)}</span>
              </button>
            ))}
          </div>
        )}

        {step === 'pin' && (
          <>
            <label className={fieldLabel()}>
              PIN
              <input
                ref={pinRef}
                type="password"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={pin}
                maxLength={6}
                disabled={busy}
                onChange={(event) => applyPin(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    void submitPin()
                  }
                }}
                className={fieldInput('text-center text-2xl tracking-[0.4em]')}
                aria-label="PIN"
              />
            </label>

            <div className="grid grid-cols-3 gap-2">
              {PAD.map((key, index) => {
                if (key === '') return <span key={`empty-${index}`} />
                if (key === '⌫') {
                  return (
                    <button
                      key="back"
                      type="button"
                      className={btnGhost('min-h-14 text-xl')}
                      disabled={busy || pin.length === 0}
                      onClick={() => {
                        applyPin(pin.slice(0, -1))
                        pinRef.current?.focus()
                      }}
                    >
                      ⌫
                    </button>
                  )
                }
                return (
                  <button
                    key={key}
                    type="button"
                    className={btnGhost('min-h-14 text-xl font-bold')}
                    disabled={busy || pin.length >= 6}
                    onClick={() => pushDigit(key)}
                  >
                    {key}
                  </button>
                )
              })}
            </div>
          </>
        )}

        {info && (
          <p className="rounded-[10px] bg-brand/10 px-2.5 py-2 text-ink" role="status">
            {info}
          </p>
        )}

        {(error || authError) && (
          <p className="rounded-[10px] bg-danger-soft px-2.5 py-2 text-danger" role="alert">
            {error || authError}
          </p>
        )}

        {(step === 'pin' ? selectedIsAdmin : admins.length > 0) && (
          <button
            type="button"
            className={btnGhost()}
            disabled={busy || resettingPin || (step === 'pin' && !selectedIsAdmin)}
            onClick={() => void forgotPinForSelected()}
          >
            {resettingPin ? 'Enviando PIN…' : 'Olvidé mi PIN'}
          </button>
        )}

        <div className="flex gap-2">
          <button type="button" className={btnGhost('flex-1')} disabled={busy} onClick={goBackToCode}>
            Cambiar código
          </button>
          {step === 'pin' ? (
            <button
              type="button"
              className={btnPrimary('flex-1 min-h-12')}
              disabled={busy || !selected || pin.length < 4}
              onClick={() => void submitPin()}
            >
              {busy ? 'Entrando…' : 'Entrar'}
            </button>
          ) : (
            <button type="button" className={btnGhost('flex-1')} disabled={busy} onClick={() => void refresh()}>
              Actualizar
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
