import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useAuth } from '../auth-context'
import { useI18n, useT } from '../i18n-context'
import {
  isValidBusinessCode,
  isValidPin,
  loadRememberedBusinessCode,
  normalizeBusinessCodeInput,
  normalizePin,
  rememberBusinessCode,
  roleLabel,
  type BusinessInfo,
  type StaffUser,
} from '../lib/auth'
import { listStaffForLogin, requestStaffPinReset, resolveBusiness } from '../lib/auth-api'
import { wantsCreateBusiness } from '../lib/app-route'
import { APP_NAME } from '../lib/brand'
import { btnGhost, btnPrimary, chip, fieldInput, fieldLabel, panel } from '../lib/ui'
import { CreateBusinessScreen } from './CreateBusinessScreen'
import { LanguageSelect } from './LanguageSelect'
import { PoweredByNiva } from './PoweredByNiva'

type Step = 'code' | 'staff' | 'create'

type LoginScreenProps = {
  onBackToLanding?: () => void
}

export function LoginScreen({ onBackToLanding }: LoginScreenProps) {
  const { login, busy, error: authError } = useAuth()
  const t = useT()
  const { lang } = useI18n()
  const [step, setStep] = useState<Step>(() => (wantsCreateBusiness() ? 'create' : 'code'))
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
    if (step !== 'staff' || loadingList || !selectedId) return
    pinRef.current?.focus()
  }, [step, loadingList, selectedId])

  if (step === 'create') {
    return (
      <CreateBusinessScreen
        onCancel={() => {
          if (wantsCreateBusiness() && onBackToLanding) {
            onBackToLanding()
            return
          }
          setStep('code')
          setError(null)
          setInfo(null)
        }}
      />
    )
  }

  const admins = staffList.filter((item) => item.role === 'admin')
  const selected = staffList.find((item) => item.id === selectedId) ?? null

  const submitCode = async (event?: FormEvent) => {
    event?.preventDefault()
    if (busy || loadingList) return
    const code = normalizeBusinessCodeInput(codeInput)
    if (!isValidBusinessCode(code)) {
      setError(t('login.invalidCode'))
      return
    }
    setError(null)
    setInfo(null)
    setLoadingList(true)
    try {
      const resolved = await resolveBusiness(code)
      if (!resolved) {
        setError(t('login.notFound'))
        setLoadingList(false)
        return
      }
      const list = await listStaffForLogin(resolved.code)
      rememberBusinessCode(resolved.code)
      setBusiness(resolved)
      setStaffList(list)
      setSelectedId(list[0]?.id ?? null)
      setPin('')
      setStep('staff')
      if (list.length === 0) {
        setError(t('login.noUsers'))
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('login.codeFailed'))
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
      setInfo(t('login.resetSent', { email: result.sentTo }))
    } catch (err) {
      setError(err instanceof Error ? err.message : t('login.resetFailed'))
    } finally {
      setResettingPin(false)
    }
  }

  const forgotPinFromCode = async () => {
    if (busy || loadingList || resettingPin) return
    const code = normalizeBusinessCodeInput(codeInput)
    if (!isValidBusinessCode(code)) {
      setError(t('login.needCodeForReset'))
      return
    }
    setError(null)
    setInfo(null)
    setLoadingList(true)
    try {
      const resolved = await resolveBusiness(code)
      if (!resolved) {
        setError(t('login.notFound'))
        return
      }
      const list = await listStaffForLogin(resolved.code)
      rememberBusinessCode(resolved.code)
      setBusiness(resolved)
      setStaffList(list)
      const adminList = list.filter((item) => item.role === 'admin')
      if (adminList.length === 0) {
        setError(t('login.noAdmin'))
        setStep('staff')
        return
      }
      if (adminList.length === 1) {
        setSelectedId(adminList[0].id)
        setStep('staff')
        setLoadingList(false)
        await sendPinReset(adminList[0].id, resolved.code)
        return
      }
      setSelectedId(adminList[0]?.id ?? null)
      setStep('staff')
      setInfo(t('login.pickAdminReset'))
    } catch (err) {
      setError(err instanceof Error ? err.message : t('login.recoverFailed'))
    } finally {
      setLoadingList(false)
    }
  }

  const forgotPinForSelected = async () => {
    if (!business) return
    const target = selected?.role === 'admin' ? selected : admins[0]
    if (!target) {
      setError(t('login.pickAdmin'))
      return
    }
    if (selected?.id !== target.id) {
      setSelectedId(target.id)
    }
    const confirmed = window.confirm(t('login.resetConfirm'))
    if (!confirmed) return
    await sendPinReset(target.id, business.code)
  }

  const submitPin = async (nextPin = pinRefValue.current) => {
    if (!selected) {
      setError(t('login.pickUser'))
      return
    }
    if (!isValidPin(nextPin)) {
      setError(t('login.passwordHint'))
      return
    }
    setError(null)
    setInfo(null)
    try {
      await login(selected.id, nextPin)
    } catch (err) {
      setPin('')
      setError(err instanceof Error ? err.message : t('login.loginFailed'))
      window.requestAnimationFrame(() => pinRef.current?.focus())
    }
  }

  const applyPin = (next: string) => {
    setError(null)
    setPin(normalizePin(next))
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
        <PoweredByNiva />
        <form className={panel('flex w-full max-w-[440px] flex-col gap-4 p-6')} onSubmit={(e) => void submitCode(e)}>
          <div>
            {onBackToLanding && (
              <button
                type="button"
                className="mb-3 text-sm font-semibold text-brand hover:underline"
                onClick={onBackToLanding}
              >
                {t('login.back')}
              </button>
            )}
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <p className="font-display text-3xl font-bold tracking-tight text-brand">{APP_NAME}</p>
                <p className="mt-1 text-sm text-muted">{t('brand.appTagline')}</p>
              </div>
              <LanguageSelect className="shrink-0" />
            </div>
            <h1 className="mt-5 text-2xl font-bold tracking-tight">{t('login.businessCode')}</h1>
            <p className="mt-1 text-sm text-muted">{t('login.businessCodeHelp')}</p>
          </div>

          <label className={fieldLabel()}>
            {t('login.code')}
            <input
              value={codeInput}
              onChange={(event) => setCodeInput(normalizeBusinessCodeInput(event.target.value))}
              autoFocus
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              maxLength={16}
              className={fieldInput('tracking-[0.18em] uppercase')}
              aria-label={t('login.businessCode')}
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
            {loadingList ? t('login.searching') : t('login.continue')}
          </button>

          <button
            type="button"
            className={btnGhost()}
            disabled={busy || loadingList || resettingPin || codeInput.length < 3}
            onClick={() => void forgotPinFromCode()}
          >
            {resettingPin ? t('login.sending') : t('login.forgotPassword')}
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
            {t('login.createBusiness')}
          </button>
        </form>
      </div>
    )
  }

  return (
    <div className="grid min-h-dvh place-items-center bg-paper p-4">
      <PoweredByNiva />
      <div className={panel('flex w-full max-w-[440px] flex-col gap-4 p-6')}>
        <div>
          <p className="text-xs font-bold tracking-[0.12em] text-muted uppercase">
            {business?.code ?? t('login.business')}
            {business?.name ? ` · ${business.name}` : ''}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">{t('login.signIn')}</h1>
          <p className="mt-1 text-sm text-muted">{t('login.chooseUserHelp')}</p>
        </div>

        {loadingList ? (
          <p className="text-sm text-muted">{t('login.loadingUsers')}</p>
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
                  window.requestAnimationFrame(() => pinRef.current?.focus())
                }}
              >
                <span className="block">{item.name}</span>
                <span className="mt-0.5 block text-[11px] opacity-70">{roleLabel(item.role, lang)}</span>
              </button>
            ))}
          </div>
        )}

        <label className={fieldLabel()}>
          {t('login.password')}
          <input
            ref={pinRef}
            type="password"
            autoComplete="current-password"
            value={pin}
            maxLength={32}
            disabled={busy || loadingList || !selected}
            onChange={(event) => applyPin(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                void submitPin()
              }
            }}
            className={fieldInput()}
            aria-label={t('login.password')}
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

        {admins.length > 0 && (
          <button
            type="button"
            className={btnGhost()}
            disabled={busy || resettingPin}
            onClick={() => void forgotPinForSelected()}
          >
            {resettingPin ? t('login.sending') : t('login.forgotPassword')}
          </button>
        )}

        <div className="flex gap-2">
          <button type="button" className={btnGhost('flex-1')} disabled={busy} onClick={goBackToCode}>
            {t('login.changeCode')}
          </button>
          <button
            type="button"
            className={btnPrimary('flex-1 min-h-12')}
            disabled={busy || loadingList || !selected || !isValidPin(pin)}
            onClick={() => void submitPin()}
          >
            {busy ? t('login.entering') : t('common.enter')}
          </button>
        </div>
      </div>
    </div>
  )
}
