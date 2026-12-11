import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { useAuth } from '../auth-context'
import { cn } from '../lib/cn'
import { useI18n, useT } from '../i18n-context'
import { LanguageSelect } from './LanguageSelect'
import { getBusinessRecoveryEmail, updateBusinessRecoveryEmail } from '../lib/auth-api'
import { isValidEmail, normalizeEmailInput } from '../lib/auth'
import {
  cancelMercadoPagoSubscription,
  createMercadoPagoCheckout,
  fetchBillingStatus,
  formatProPriceLabel,
  subscriptionStatusLabel,
  type BillingStatus,
} from '../lib/billing'
import { subscriptionEndsSummary } from '../lib/entitlements'
import { formatDate } from '../lib/format'
import {
  CASHIER_PERMISSION_FIELDS,
  DEFAULT_RECEIPT_FOOTER,
  localizeReceiptFooter,
  normalizeCategoryName,
  type CashierPermissions,
  type PosSettings,
} from '../lib/settings'
import { TIMEZONE_OPTIONS, timeZoneLabel } from '../lib/timezone'
import {
  applyTheme,
  deriveBrandVariants,
  DEFAULT_THEME,
  isHexColor,
  normalizeHexColor,
  THEME_FIELDS,
  THEME_PRESETS,
  themesEqual,
  type ThemeColorKey,
  type ThemeColors,
} from '../lib/theme'
import { btnGhost, btnPrimary, chip, fieldInput, fieldLabel, panel } from '../lib/ui'
import { useSettings } from '../settings-context'
import { useEntitlements } from '../use-entitlements'
import { getPaymentLabel, PAYMENT_METHODS, type PaymentMethod } from '../types'
import { StaffUsersPanel } from './StaffUsersPanel'

type SettingsSection =
  | 'general'
  | 'plan'
  | 'caja'
  | 'pagos'
  | 'productos'
  | 'estilos'
  | 'permisos'
  | 'usuarios'

const SECTION_META: { id: SettingsSection; key: string; adminOnly?: boolean }[] = [
  { id: 'general', key: 'general' },
  { id: 'plan', key: 'plan', adminOnly: true },
  { id: 'caja', key: 'caja' },
  { id: 'pagos', key: 'payments' },
  { id: 'productos', key: 'products' },
  { id: 'estilos', key: 'styles' },
  { id: 'permisos', key: 'permissions', adminOnly: true },
  { id: 'usuarios', key: 'users', adminOnly: true },
]

export function SettingsView() {
  const { isAdmin, refresh: refreshAuth } = useAuth()
  const t = useT()
  const { lang } = useI18n()
  const entitlements = useEntitlements()
  const { settings, updateSettings, resetSettings, busy } = useSettings()
  const visibleSections = useMemo(
    () =>
      SECTION_META.filter((item) => isAdmin || !item.adminOnly).map((item) => ({
        id: item.id,
        adminOnly: item.adminOnly,
        label: t(`settings.${item.key}`),
        description: t(`settings.${item.key}Help`),
      })),
    [isAdmin, t],
  )
  const [section, setSection] = useState<SettingsSection>('general')
  const [draft, setDraft] = useState<PosSettings>(settings)
  const [categoryDraft, setCategoryDraft] = useState('')
  const [recoveryEmail, setRecoveryEmail] = useState('')
  const [savedRecoveryEmail, setSavedRecoveryEmail] = useState('')
  const [emailLoading, setEmailLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [billing, setBilling] = useState<BillingStatus | null>(null)
  const [billingLoading, setBillingLoading] = useState(false)
  const [billingBusy, setBillingBusy] = useState(false)
  const [billingInfo, setBillingInfo] = useState<string | null>(null)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const settingsDirty = JSON.stringify(draft) !== JSON.stringify(settings)
  const emailDirty =
    isAdmin && normalizeEmailInput(recoveryEmail) !== normalizeEmailInput(savedRecoveryEmail)
  const dirty = settingsDirty || emailDirty

  const refreshBilling = useCallback(async () => {
    if (!isAdmin) return
    setBillingLoading(true)
    try {
      setBilling(await fetchBillingStatus())
    } catch (err) {
      setBilling(null)
      setError(err instanceof Error ? err.message : t('settings.loadBillingFailed'))
    } finally {
      setBillingLoading(false)
    }
  }, [isAdmin, t])

  useEffect(() => {
    if (section !== 'plan' || !isAdmin) return
    void refreshBilling()
  }, [section, isAdmin, refreshBilling])

  useEffect(() => {
    if (!visibleSections.some((item) => item.id === section)) {
      setSection(visibleSections[0]?.id ?? 'general')
    }
  }, [section, visibleSections])

  useEffect(() => {
    setDraft(settings)
  }, [settings])

  useEffect(() => {
    if (!isAdmin) return
    let cancelled = false
    setEmailLoading(true)
    void getBusinessRecoveryEmail()
      .then((email) => {
        if (cancelled) return
        const value = email ?? ''
        setRecoveryEmail(value)
        setSavedRecoveryEmail(value)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setError(err instanceof Error ? err.message : t('settings.loadEmailFailed'))
      })
      .finally(() => {
        if (!cancelled) setEmailLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [isAdmin, t])

  useEffect(() => {
    applyTheme(draft.theme)
  }, [draft.theme])

  useEffect(() => {
    return () => applyTheme(settings.theme)
  }, [settings.theme])

  const togglePayment = (method: PaymentMethod) => {
    setDraft((current) => {
      const exists = current.enabledPayments.includes(method)
      if (exists) {
        if (current.enabledPayments.length === 1) return current
        return {
          ...current,
          enabledPayments: current.enabledPayments.filter((item) => item !== method),
        }
      }
      return { ...current, enabledPayments: [...current.enabledPayments, method] }
    })
    setSaved(false)
  }

  const patchDraft = (patch: Partial<PosSettings>) => {
    setDraft((current) => ({ ...current, ...patch }))
    setSaved(false)
    setError(null)
  }

  const patchTheme = (theme: ThemeColors) => {
    patchDraft({ theme })
  }

  const patchThemeColor = (key: ThemeColorKey, raw: string) => {
    const hex = normalizeHexColor(raw)
    if (!hex) return
    setDraft((current) => ({
      ...current,
      theme: { ...current.theme, [key]: hex },
    }))
    setSaved(false)
    setError(null)
  }

  const addSuggestedCategory = () => {
    const name = normalizeCategoryName(categoryDraft)
    if (!name) {
      setError(t('settings.categoryNameRequired'))
      setSection('productos')
      return
    }
    setDraft((current) => {
      if (current.suggestedCategories.some((item) => item.toLowerCase() === name.toLowerCase())) {
        return current
      }
      return {
        ...current,
        suggestedCategories: [...current.suggestedCategories, name].sort((a, b) =>
          a.localeCompare(b, 'es'),
        ),
      }
    })
    setCategoryDraft('')
    setSaved(false)
    setError(null)
  }

  const removeSuggestedCategory = (name: string) => {
    setDraft((current) => {
      if (current.suggestedCategories.length <= 1) return current
      const next = current.suggestedCategories.filter((item) => item !== name)
      const defaultCategory =
        current.defaultCategory === name ? (next[0] ?? current.defaultCategory) : current.defaultCategory
      return { ...current, suggestedCategories: next, defaultCategory }
    })
    setSaved(false)
    setError(null)
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (busy || emailLoading) return
    if (section === 'usuarios') return
    if (!draft.businessName.trim()) {
      setError(t('settings.businessNameRequired'))
      setSection('general')
      return
    }
    const normalizedEmail = normalizeEmailInput(recoveryEmail)
    if (isAdmin && normalizedEmail && !isValidEmail(normalizedEmail)) {
      setError(t('settings.emailInvalid'))
      setSection('general')
      return
    }
    if (!Number.isInteger(draft.lowStockThreshold) || draft.lowStockThreshold < 0) {
      setError(t('settings.lowStockInteger'))
      setSection('caja')
      return
    }
    if (draft.enabledPayments.length === 0) {
      setError(t('settings.keepOnePayment'))
      setSection('pagos')
      return
    }
    if (!normalizeCategoryName(draft.defaultCategory)) {
      setError(t('settings.defaultCategoryRequired'))
      setSection('productos')
      return
    }
    if (draft.suggestedCategories.length === 0) {
      setError(t('settings.keepOneCategory'))
      setSection('productos')
      return
    }
    if (!Number.isInteger(draft.defaultStock) || draft.defaultStock < 0) {
      setError(t('settings.defaultStockInteger'))
      setSection('productos')
      return
    }
    if (
      !Number.isFinite(draft.maxDiscountPercent) ||
      draft.maxDiscountPercent < 0 ||
      draft.maxDiscountPercent > 100
    ) {
      setError(t('settings.maxDiscountRange'))
      setSection('caja')
      return
    }
    if (
      !Number.isFinite(draft.requirePinAbovePercent) ||
      draft.requirePinAbovePercent < 0 ||
      draft.requirePinAbovePercent > 100
    ) {
      setError(t('settings.adminPinThresholdRange'))
      setSection('caja')
      return
    }
    void (async () => {
      try {
        if (settingsDirty) {
          const next = await updateSettings(draft)
          setDraft(next)
        }
        if (emailDirty) {
          const savedEmail = await updateBusinessRecoveryEmail(normalizedEmail || null)
          const value = savedEmail ?? ''
          setRecoveryEmail(value)
          setSavedRecoveryEmail(value)
        }
        setError(null)
        setSaved(true)
      } catch (err: unknown) {
        setSaved(false)
        setError(err instanceof Error ? err.message : t('settings.saveFailed'))
      }
    })()
  }

  const patchPermission = (key: keyof CashierPermissions, value: boolean) => {
    setDraft((current) => {
      const cashierPermissions = { ...current.cashierPermissions, [key]: value }
      if (key === 'productosEditar' && value) cashierPermissions.productosVer = true
      if (key === 'productosVer' && !value) cashierPermissions.productosEditar = false
      if (key === 'anularVentas' && value) cashierPermissions.ventas = true
      if (key === 'ventas' && !value) cashierPermissions.anularVentas = false
      return { ...current, cashierPermissions }
    })
    setSaved(false)
    setError(null)
  }

  const current = visibleSections.find((item) => item.id === section) ?? visibleSections[0]

  return (
    <form className="flex min-h-0 flex-1 flex-col gap-4" onSubmit={submit}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">{t('settings.title')}</h1>
          <p className="max-w-[52ch] text-sm text-muted">{t('settings.help')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {saved && !dirty && !busy && (
            <span className="text-sm font-semibold text-brand-dark">{t('settings.saved')}</span>
          )}
          {isAdmin && (
            <button
              type="button"
              className={btnGhost()}
              disabled={busy}
              onClick={() => {
                const accepted = window.confirm(t('settings.resetConfirm'))
                if (!accepted) return
                void resetSettings()
                  .then((next) => {
                    setDraft(next)
                    setError(null)
                    setSaved(true)
                  })
                  .catch((err: unknown) => {
                    setError(err instanceof Error ? err.message : t('settings.resetFailed'))
                  })
              }}
            >
              {t('settings.reset')}
            </button>
          )}
          {section !== 'usuarios' && (
            <button type="submit" className={btnPrimary('min-h-11')} disabled={!dirty || busy}>
              {busy ? t('common.saving') : t('settings.saveChanges')}
            </button>
          )}
        </div>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 md:grid-cols-[220px_minmax(0,1fr)]">
        <aside className={panel('flex flex-col gap-1 p-2 max-md:flex-row max-md:flex-wrap max-md:overflow-x-auto')}>
          {visibleSections.map((item) => {
            const active = section === item.id
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => setSection(item.id)}
                className={cn(
                  'rounded-xl px-3 py-2.5 text-left transition-colors max-md:whitespace-nowrap',
                  active
                    ? 'bg-brand-soft font-semibold text-brand-dark'
                    : 'text-ink hover:bg-paper',
                )}
              >
                <span className="block text-sm">{item.label}</span>
                <span className="mt-0.5 block text-xs text-muted max-md:hidden">{item.description}</span>
              </button>
            )
          })}
        </aside>

        <section className={panel('flex min-h-0 flex-col gap-4 overflow-auto p-4 md:p-5')}>
          <div>
            <h2 className="text-lg font-bold tracking-tight">{current.label}</h2>
            <p className="text-sm text-muted">{current.description}</p>
          </div>

          {section === 'general' && (
            <SettingsBlock>
              <div className={fieldLabel()}>
                <LanguageSelect />
                <span className="mt-1 block text-xs font-normal text-muted">{t('settings.languageHelp')}</span>
              </div>
              <label className={fieldLabel()}>
                {t('settings.timezone')}
                <select
                  value={draft.timezone}
                  onChange={(event) => patchDraft({ timezone: event.target.value })}
                  className={fieldInput()}
                >
                  {TIMEZONE_OPTIONS.map((item) => (
                    <option key={item.id} value={item.id}>
                      {timeZoneLabel(item.id, lang)}
                    </option>
                  ))}
                </select>
                <span className="mt-1 block text-xs font-normal text-muted">
                  {t('settings.timezoneHelp')}
                </span>
              </label>
              <label className={fieldLabel()}>
                {t('settings.businessName')}
                <input
                  value={draft.businessName}
                  onChange={(event) => patchDraft({ businessName: event.target.value })}
                  maxLength={60}
                  className={fieldInput()}
                />
              </label>
              <label className={fieldLabel()}>
                {t('settings.tagline')}
                <input
                  value={draft.tagline}
                  onChange={(event) => patchDraft({ tagline: event.target.value })}
                  maxLength={80}
                  placeholder={t('brand.defaultBusinessTagline')}
                  className={fieldInput()}
                />
              </label>
              <label className={fieldLabel()}>
                {t('settings.receiptFooter')}
                <input
                  value={
                    draft.receiptFooter === DEFAULT_RECEIPT_FOOTER
                      ? localizeReceiptFooter(draft.receiptFooter, t)
                      : draft.receiptFooter
                  }
                  onChange={(event) => patchDraft({ receiptFooter: event.target.value })}
                  maxLength={120}
                  placeholder={t('receipt.defaultFooter')}
                  className={fieldInput()}
                />
              </label>
              {isAdmin && (
                <label className={fieldLabel()}>
                  {t('settings.recoveryEmail')}
                  <input
                    type="email"
                    value={recoveryEmail}
                    onChange={(event) => {
                      setRecoveryEmail(event.target.value)
                      setSaved(false)
                      setError(null)
                    }}
                    autoComplete="email"
                    inputMode="email"
                    maxLength={160}
                    disabled={emailLoading}
                    placeholder={emailLoading ? t('common.loading') : t('createBusiness.emailHelp')}
                    className={fieldInput()}
                  />
                  <span className="mt-1 block text-xs font-normal text-muted">
                    {t('createBusiness.emailHelp')}
                  </span>
                </label>
              )}
            </SettingsBlock>
          )}

          {section === 'plan' && isAdmin && (
            <SettingsBlock>
              <div className="rounded-2xl border border-line bg-card px-4 py-4">
                <p className="text-xs font-bold tracking-[0.12em] text-muted uppercase">
                  {t('settings.currentPlan')}
                </p>
                <p className="mt-1 text-2xl font-bold tracking-tight">{entitlements.statusLabel}</p>
                {entitlements.isTrial && entitlements.trialDaysLeft != null && (
                  <p className="mt-1 text-sm text-muted">
                    {entitlements.trialDaysLeft === 0
                      ? t('settings.trialEndsTodayShort')
                      : entitlements.trialDaysLeft === 1
                        ? t('settings.trialDaysLeftOne', { n: entitlements.trialDaysLeft })
                        : t('settings.trialDaysLeftMany', { n: entitlements.trialDaysLeft })}
                  </p>
                )}
                {entitlements.isExpired && (
                  <p className="mt-1 text-sm text-muted">{t('billing.expiredAccess')}</p>
                )}
                {entitlements.isPro && (
                  <>
                    <p className="mt-1 text-sm text-muted">{t('billing.fullAccess')}</p>
                    {entitlements.subscriptionEndsAt ? (
                      <p className="mt-2 text-sm font-medium text-ink">
                        {subscriptionEndsSummary(entitlements.subscriptionEndsAt, formatDate, t)}
                      </p>
                    ) : (
                      <p className="mt-2 text-sm text-muted">{t('billing.noEndDate')}</p>
                    )}
                  </>
                )}
                <p className="mt-3 text-sm text-muted">
                  {t('settings.mercadoPago')}{' '}
                  <strong className="text-ink">
                    {billingLoading
                      ? t('common.loading')
                      : subscriptionStatusLabel(
                          billing?.subscriptionStatus ?? entitlements.subscriptionStatus,
                          lang,
                        )}
                  </strong>
                  {billing?.latest?.payerEmail ? ` · ${billing.latest.payerEmail}` : null}
                </p>
                <p className="mt-1 text-sm text-muted">
                  {t('settings.proPrice', { price: formatProPriceLabel(t) })}
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-2xl border border-line bg-white px-3.5 py-3">
                  <strong className="text-sm">{t('settings.trialPro')}</strong>
                  <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-muted">
                    <li>{t('settings.trialFeature1')}</li>
                    <li>{t('settings.trialFeature2')}</li>
                    <li>{t('settings.trialFeature3')}</li>
                    <li>{t('settings.trialFeature4')}</li>
                  </ul>
                </div>
                <div className="rounded-2xl border border-brand/30 bg-brand-soft px-3.5 py-3">
                  <strong className="text-sm text-brand-dark">Pro</strong>
                  <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-brand-dark/80">
                    <li>{t('settings.proFeature1')}</li>
                    <li>{t('settings.proFeature2')}</li>
                    <li>{t('settings.proFeature3')}</li>
                    <li>{t('settings.proFeature4')}</li>
                  </ul>
                </div>
              </div>

              {billingInfo && (
                <p className="rounded-[10px] bg-brand-soft px-2.5 py-2 text-sm text-brand-dark" role="status">
                  {billingInfo}
                </p>
              )}

              <div className="flex flex-wrap gap-2">
                {(!entitlements.isPro ||
                  entitlements.subscriptionExpired ||
                  (entitlements.subscriptionDaysLeft != null &&
                    entitlements.subscriptionDaysLeft <= 1) ||
                  billing?.subscriptionStatus === 'pending' ||
                  billing?.subscriptionStatus === 'cancelled' ||
                  billing?.subscriptionStatus === 'paused') && (
                  <button
                    type="button"
                    className={btnPrimary()}
                    disabled={billingBusy}
                    onClick={() => {
                      void (async () => {
                        setBillingBusy(true)
                        setError(null)
                        setBillingInfo(null)
                        try {
                          const result = await createMercadoPagoCheckout()
                          if (!result.ok) {
                            setError(result.error)
                            return
                          }
                          if (result.alreadyActive) {
                            setBillingInfo(result.message ?? t('settings.proAlreadyActive'))
                            await refreshBilling()
                            return
                          }
                          window.location.assign(result.checkoutUrl)
                        } catch (err) {
                          setError(err instanceof Error ? err.message : t('settings.checkoutFailed'))
                        } finally {
                          setBillingBusy(false)
                        }
                      })()
                    }}
                  >
                    {billingBusy
                      ? t('billing.redirecting')
                      : entitlements.isPro
                        ? t('billing.renewMp')
                        : t('billing.subscribeMp')}
                  </button>
                )}

                {(billing?.subscriptionStatus === 'authorized' ||
                  billing?.subscriptionStatus === 'paused' ||
                  (entitlements.isPro &&
                    Boolean(billing?.mpPreapprovalId) &&
                    billing?.subscriptionStatus !== 'cancelled')) && (
                  <>
                    {!confirmCancel ? (
                      <button
                        type="button"
                        className={btnGhost()}
                        disabled={billingBusy || billingLoading}
                        onClick={() => {
                          setConfirmCancel(true)
                          setError(null)
                          setBillingInfo(null)
                        }}
                      >
                        {t('billing.cancelSub')}
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          className={btnPrimary()}
                          disabled={billingBusy}
                          onClick={() => {
                            void (async () => {
                              setBillingBusy(true)
                              setError(null)
                              setBillingInfo(null)
                              try {
                                const result = await cancelMercadoPagoSubscription()
                                if (!result.ok) {
                                  setError(result.error ?? t('settings.cancelFailed'))
                                  return
                                }
                                setBillingInfo(result.message ?? t('settings.cancelledOk'))
                                setConfirmCancel(false)
                                await refreshBilling()
                                await refreshAuth()
                              } catch (err) {
                                setError(
                                  err instanceof Error
                                    ? err.message
                                    : t('settings.cancelFailed'),
                                )
                              } finally {
                                setBillingBusy(false)
                              }
                            })()
                          }}
                        >
                          {billingBusy ? t('settings.cancelling') : t('billing.confirmCancel')}
                        </button>
                        <button
                          type="button"
                          className={btnGhost()}
                          disabled={billingBusy}
                          onClick={() => setConfirmCancel(false)}
                        >
                          {t('common.no')}
                        </button>
                      </>
                    )}
                  </>
                )}

                <button
                  type="button"
                  className={btnGhost()}
                  disabled={billingLoading || billingBusy}
                  onClick={() => void refreshBilling()}
                >
                  {t('settings.refreshStatus')}
                </button>
              </div>

              {confirmCancel && (
                <p className="text-sm text-muted">
                  {t('settings.cancelConfirmHelp', {
                    date: entitlements.subscriptionEndsAt
                      ? formatDate(entitlements.subscriptionEndsAt)
                      : t('settings.paidPeriodEnd'),
                  })}
                </p>
              )}

              <p className="text-xs text-muted">{t('settings.billingNote')}</p>
            </SettingsBlock>
          )}

          {section === 'caja' && (
            <SettingsBlock>
              <label className={fieldLabel()}>
                {t('settings.lowStockDefault')}
                <input
                  value={String(draft.lowStockThreshold)}
                  onChange={(event) => {
                    const next = event.target.value.replace(/\D/g, '')
                    patchDraft({ lowStockThreshold: next === '' ? 0 : Number(next) })
                  }}
                  inputMode="numeric"
                  className={fieldInput()}
                />
                <span className="text-xs text-muted">{t('settings.lowStockDefaultHelp')}</span>
              </label>
              <label className="flex items-center gap-3 rounded-xl border border-line bg-white px-3.5 py-3">
                <input
                  type="checkbox"
                  checked={draft.showScanHints}
                  onChange={(event) => patchDraft({ showScanHints: event.target.checked })}
                  className="size-4 accent-brand"
                />
                <span className="text-sm">{t('settings.showScanHints')}</span>
              </label>
              <label className={fieldLabel()}>
                {t('settings.scanToastDuration')}
                <input
                  value={String(Math.round(draft.scanToastMs / 100) / 10)}
                  onChange={(event) => {
                    const next = event.target.value.replace(',', '.').replace(/[^\d.]/g, '')
                    if (next === '' || next === '.') {
                      patchDraft({ scanToastMs: 0 })
                      return
                    }
                    const seconds = Number(next)
                    if (!Number.isFinite(seconds)) return
                    patchDraft({ scanToastMs: Math.round(seconds * 1000) })
                  }}
                  inputMode="decimal"
                  className={fieldInput()}
                />
                <span className="text-xs text-muted">{t('settings.scanToastHelp')}</span>
              </label>
              <label className="flex items-start gap-3 rounded-xl border border-line bg-white px-3.5 py-3">
                <input
                  type="checkbox"
                  checked={draft.cashShiftsEnabled}
                  onChange={(event) => patchDraft({ cashShiftsEnabled: event.target.checked })}
                  className="mt-0.5 size-4 accent-brand"
                />
                <span>
                  <span className="block text-sm">{t('settings.cashShifts')}</span>
                  <span className="mt-0.5 block text-xs text-muted">{t('settings.cashShiftsHelp')}</span>
                </span>
              </label>
              <label className="flex items-start gap-3 rounded-xl border border-line bg-white px-3.5 py-3">
                <input
                  type="checkbox"
                  checked={draft.kioskModeEnabled}
                  onChange={(event) => patchDraft({ kioskModeEnabled: event.target.checked })}
                  className="mt-0.5 size-4 accent-brand"
                />
                <span>
                  <span className="block text-sm">{t('settings.kioskMode')}</span>
                  <span className="mt-0.5 block text-xs text-muted">{t('settings.kioskModeHelp')}</span>
                </span>
              </label>
              <label className="flex items-start gap-3 rounded-xl border border-line bg-white px-3.5 py-3">
                <input
                  type="checkbox"
                  checked={draft.autoPrintReceipt}
                  onChange={(event) => patchDraft({ autoPrintReceipt: event.target.checked })}
                  className="mt-0.5 size-4 accent-brand"
                />
                <span>
                  <span className="block text-sm">{t('settings.autoPrint')}</span>
                  <span className="mt-0.5 block text-xs text-muted">{t('settings.autoPrintHelp')}</span>
                </span>
              </label>
              <label className="flex items-start gap-3 rounded-xl border border-line bg-white px-3.5 py-3">
                <input
                  type="checkbox"
                  checked={draft.discountsEnabled}
                  onChange={(event) => patchDraft({ discountsEnabled: event.target.checked })}
                  className="mt-0.5 size-4 accent-brand"
                />
                <span>
                  <span className="block text-sm">{t('settings.discounts')}</span>
                  <span className="mt-0.5 block text-xs text-muted">{t('settings.discountsHelp')}</span>
                </span>
              </label>
              {draft.discountsEnabled && (
                <>
                  <label className={fieldLabel()}>
                    {t('settings.maxDiscount')}
                    <input
                      value={String(draft.maxDiscountPercent)}
                      onChange={(event) => {
                        const next = event.target.value.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1')
                        patchDraft({
                          maxDiscountPercent: next === '' ? 0 : Number(next),
                        })
                      }}
                      inputMode="decimal"
                      className={fieldInput()}
                    />
                  </label>
                  <label className={fieldLabel()}>
                    {t('settings.requirePinAbove')}
                    <input
                      value={String(draft.requirePinAbovePercent)}
                      onChange={(event) => {
                        const next = event.target.value.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1')
                        patchDraft({
                          requirePinAbovePercent: next === '' ? 0 : Number(next),
                        })
                      }}
                      inputMode="decimal"
                      className={fieldInput()}
                    />
                    <span className="text-xs text-muted">{t('settings.requirePinAboveHelp')}</span>
                  </label>
                </>
              )}
            </SettingsBlock>
          )}

          {section === 'pagos' && (
            <SettingsBlock>
              <fieldset>
                <legend className="mb-2 text-[13px] text-muted">{t('settings.enabledPayments')}</legend>
                <div className="flex flex-wrap gap-2">
                  {PAYMENT_METHODS.map((method) => {
                    const active = draft.enabledPayments.includes(method.id)
                    return (
                      <button
                        key={method.id}
                        type="button"
                        aria-pressed={active}
                        className={chip(active)}
                        onClick={() => togglePayment(method.id)}
                      >
                        {getPaymentLabel(method.id, t)}
                      </button>
                    )
                  })}
                </div>
              </fieldset>
            </SettingsBlock>
          )}

          {section === 'productos' && (
            <SettingsBlock>
              <label className={fieldLabel()}>
                {t('settings.defaultCategory')}
                <select
                  value={draft.defaultCategory}
                  onChange={(event) => patchDraft({ defaultCategory: event.target.value })}
                  className={fieldInput()}
                >
                  {draft.suggestedCategories.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </label>

              <div className="flex flex-col gap-2">
                <span className="text-[13px] text-muted">{t('settings.suggestedCategories')}</span>
                <div className="flex flex-wrap gap-2">
                  {draft.suggestedCategories.map((item) => {
                    const isDefault = item === draft.defaultCategory
                    return (
                      <button
                        key={item}
                        type="button"
                        className={chip(isDefault)}
                        title={
                          isDefault ? t('settings.defaultCategory') : t('settings.removeCategory')
                        }
                        onClick={() => {
                          if (isDefault) return
                          removeSuggestedCategory(item)
                        }}
                      >
                        {item}
                        {!isDefault && <span className="ml-1 opacity-60">×</span>}
                      </button>
                    )
                  })}
                </div>
                <div className="flex flex-wrap gap-2">
                  <input
                    value={categoryDraft}
                    onChange={(event) => setCategoryDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault()
                        addSuggestedCategory()
                      }
                    }}
                    maxLength={40}
                    placeholder={t('settings.newCategory')}
                    className={fieldInput('min-w-[160px] flex-1')}
                  />
                  <button type="button" className={btnGhost()} onClick={addSuggestedCategory}>
                    {t('common.add')}
                  </button>
                </div>
                <p className="text-xs text-muted">{t('settings.suggestedCategoriesHelp')}</p>
              </div>

              <label className={fieldLabel()}>
                {t('settings.defaultStock')}
                <input
                  value={String(draft.defaultStock)}
                  onChange={(event) => {
                    const next = event.target.value.replace(/\D/g, '')
                    patchDraft({ defaultStock: next === '' ? 0 : Number(next) })
                  }}
                  inputMode="numeric"
                  className={fieldInput()}
                />
              </label>

              <label className="flex items-center gap-3 rounded-xl border border-line bg-white px-3.5 py-3">
                <input
                  type="checkbox"
                  checked={draft.showRestoreExamples}
                  onChange={(event) => patchDraft({ showRestoreExamples: event.target.checked })}
                  className="size-4 accent-brand"
                />
                <span className="text-sm">{t('settings.showRestoreExamples')}</span>
              </label>
            </SettingsBlock>
          )}

          {section === 'permisos' && isAdmin && (
            <SettingsBlock>
              <p className="text-sm text-muted">{t('settings.cashierPermissionsIntro')}</p>
              <ul className="flex flex-col gap-2">
                {CASHIER_PERMISSION_FIELDS.map((field) => {
                  const enabled = draft.cashierPermissions[field.key]
                  return (
                    <li key={field.key}>
                      <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-line bg-card px-3.5 py-3">
                        <input
                          type="checkbox"
                          className="mt-1 size-4 accent-[var(--brand)]"
                          checked={enabled}
                          onChange={(event) => patchPermission(field.key, event.target.checked)}
                        />
                        <span className="min-w-0">
                          <strong className="block text-sm">{t(`permissions.${field.key}`)}</strong>
                          <span className="mt-0.5 block text-xs text-muted">
                            {t(`permissions.${field.key}Help`)}
                          </span>
                        </span>
                      </label>
                    </li>
                  )
                })}
              </ul>
            </SettingsBlock>
          )}

          {section === 'usuarios' && isAdmin && <StaffUsersPanel />}

          {section === 'estilos' && (
            <div className="flex max-w-2xl flex-col gap-5">
              <div className="flex flex-col gap-2">
                <span className="text-[13px] text-muted">{t('settings.quickPalettes')}</span>
                <div className="flex flex-wrap gap-2">
                  {THEME_PRESETS.map((preset) => {
                    const active = themesEqual(draft.theme, preset.theme)
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        aria-pressed={active}
                        className={chip(active)}
                        onClick={() => patchTheme({ ...preset.theme })}
                      >
                        <span
                          className="mr-2 inline-block size-3 rounded-full border border-black/10"
                          style={{ background: preset.theme.brand }}
                          aria-hidden="true"
                        />
                        {t(`settings.themePreset.${preset.id}`)}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="rounded-2xl border border-line bg-paper p-4">
                <p className="mb-3 text-[13px] text-muted">{t('settings.preview')}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" className={btnPrimary()}>
                    {t('pos.charge')}
                  </button>
                  <button type="button" className={btnGhost()}>
                    {t('common.cancel')}
                  </button>
                  <span className="rounded-full bg-brand-soft px-3 py-1.5 text-sm font-semibold text-brand-dark">
                    {t('settings.accent')}
                  </span>
                  <span className="rounded-full bg-amber-soft px-3 py-1.5 text-sm font-semibold text-amber">
                    {t('settings.lowStockBadge')}
                  </span>
                  <span className="rounded-full bg-danger-soft px-3 py-1.5 text-sm font-semibold text-danger">
                    {t('settings.errorBadge')}
                  </span>
                </div>
                <div className="mt-3 rounded-xl bg-ink px-3.5 py-2.5 text-cream">
                  <strong className="block text-sm">
                    {draft.businessName || t('brand.defaultBusinessName')}
                  </strong>
                  <span className="text-xs text-cream/70">
                    {draft.tagline || t('brand.defaultBusinessTagline')}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {THEME_FIELDS.map((field) => (
                  <ColorField
                    key={field.key}
                    label={t(`settings.theme.${field.key}`)}
                    hint={t(`settings.theme.${field.key}Hint`)}
                    value={draft.theme[field.key]}
                    onChange={(next) => patchThemeColor(field.key, next)}
                  />
                ))}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={btnGhost()}
                  onClick={() =>
                    patchTheme({
                      ...draft.theme,
                      ...deriveBrandVariants(draft.theme.brand),
                    })
                  }
                >
                  {t('settings.deriveBrand')}
                </button>
                <button
                  type="button"
                  className={btnGhost()}
                  disabled={themesEqual(draft.theme, DEFAULT_THEME)}
                  onClick={() => patchTheme({ ...DEFAULT_THEME })}
                >
                  {t('settings.resetColors')}
                </button>
              </div>
            </div>
          )}

          {error && (
            <p className="rounded-[10px] bg-danger-soft px-2.5 py-2 text-danger" role="alert">
              {error}
            </p>
          )}
        </section>
      </div>
    </form>
  )
}

function SettingsBlock({ children }: { children: ReactNode }) {
  return <div className="flex max-w-xl flex-col gap-3.5">{children}</div>
}

function ColorField({
  label,
  hint,
  value,
  onChange,
}: {
  label: string
  hint: string
  value: string
  onChange: (next: string) => void
}) {
  const [text, setText] = useState(value)

  useEffect(() => {
    setText(value)
  }, [value])

  return (
    <label className="flex flex-col gap-1.5 rounded-xl border border-line bg-white px-3 py-2.5">
      <span className="text-[13px] font-semibold text-ink">{label}</span>
      <span className="text-xs text-muted">{hint}</span>
      <span className="mt-1 flex items-center gap-2">
        <input
          type="color"
          value={isHexColor(value) ? value : '#000000'}
          onChange={(event) => onChange(event.target.value)}
          className="size-11 shrink-0 cursor-pointer rounded-lg border border-line bg-white p-1"
          aria-label={label}
        />
        <input
          value={text}
          onChange={(event) => {
            const next = event.target.value
            setText(next)
            const hex = normalizeHexColor(next)
            if (hex) onChange(hex)
          }}
          onBlur={() => setText(value)}
          spellCheck={false}
          maxLength={7}
          className={fieldInput('font-mono uppercase')}
        />
      </span>
    </label>
  )
}

export function SettingsGearButton({
  active = false,
  onClick,
}: {
  active?: boolean
  onClick: () => void
}) {
  const t = useT()
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={t('settings.title')}
      aria-current={active ? 'page' : undefined}
      title={t('settings.title')}
      className={cn(
        'grid size-10 place-items-center rounded-xl transition-colors',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
        active ? 'bg-cream text-ink' : 'text-cream hover:bg-white/10',
      )}
    >
      <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
        <path
          fill="currentColor"
          d="M19.14 12.94c.04-.31.06-.63.06-.94s-.02-.63-.06-.94l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.6-.22l-2.39.96a7.1 7.1 0 0 0-1.63-.94l-.36-2.54A.5.5 0 0 0 13.9 2h-3.8a.5.5 0 0 0-.49.42l-.36 2.54c-.59.22-1.14.53-1.63.94l-2.39-.96a.5.5 0 0 0-.6.22L2.71 8.48a.5.5 0 0 0 .12.64l2.03 1.58c-.04.31-.06.63-.06.94s.02.63.06.94L2.83 14.52a.5.5 0 0 0-.12.64l1.92 3.32c.13.23.4.32.64.22l2.39-.96c.49.41 1.04.72 1.63.94l.36 2.54c.05.24.25.42.49.42h3.8c.24 0 .44-.18.49-.42l.36-2.54c.59-.22 1.14-.53 1.63-.94l2.39.96c.24.1.51 0 .64-.22l1.92-3.32a.5.5 0 0 0-.12-.64l-2.03-1.58ZM12 15.5A3.5 3.5 0 1 1 12 8.5a3.5 3.5 0 0 1 0 7Z"
        />
      </svg>
    </button>
  )
}
