import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth-context'
import { useT } from '../i18n-context'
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
  const t = useT()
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
      setError(t('login.invalidCode'))
      return
    }
    const trimmedBiz = businessName.trim()
    if (!trimmedBiz) {
      setError(t('createBusiness.needName'))
      return
    }
    const trimmedAdmin = adminName.trim()
    if (!trimmedAdmin) {
      setError(t('createBusiness.needAdminName'))
      return
    }
    const normalizedEmail = normalizeEmailInput(email)
    if (normalizedEmail && !isValidEmail(normalizedEmail)) {
      setError(t('createBusiness.emailInvalid'))
      return
    }
    if (!isValidPin(pin)) {
      setError(t('login.passwordHint'))
      return
    }
    if (pin !== pinConfirm) {
      setError(t('createBusiness.pinMismatch'))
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
      setError(err instanceof Error ? err.message : t('createBusiness.failed'))
    })
  }

  return (
    <div className="grid min-h-dvh place-items-center bg-paper p-4">
      <PoweredByNiva />
      <form className={panel('flex w-full max-w-[440px] flex-col gap-4 p-6')} onSubmit={submit}>
        <div>
          <p className="font-display text-2xl font-bold tracking-tight text-brand">{APP_NAME}</p>
          <h1 className="mt-3 text-2xl font-bold tracking-tight">{t('createBusiness.title')}</h1>
          <p className="mt-1 text-sm text-muted">{t('createBusiness.help')}</p>
        </div>

        <label className={fieldLabel()}>
          {t('login.code')}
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
          {t('createBusiness.businessName')}
          <input
            value={businessName}
            onChange={(event) => setBusinessName(event.target.value)}
            maxLength={80}
            className={fieldInput()}
          />
        </label>

        <label className={fieldLabel()}>
          {t('createBusiness.adminName')}
          <input
            value={adminName}
            onChange={(event) => setAdminName(event.target.value)}
            maxLength={60}
            className={fieldInput()}
          />
        </label>

        <label className={fieldLabel()}>
          {t('createBusiness.emailOptional')}
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            inputMode="email"
            maxLength={160}
            placeholder={t('createBusiness.emailHelp')}
            className={fieldInput()}
          />
        </label>

        <label className={fieldLabel()}>
          {t('createBusiness.password')}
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
          {t('createBusiness.repeatPassword')}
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
              {t('common.back')}
            </button>
          )}
          <button type="submit" className={btnPrimary('flex-1 min-h-12')} disabled={busy}>
            {busy ? t('createBusiness.creating') : t('createBusiness.createEnter')}
          </button>
        </div>
      </form>
    </div>
  )
}
