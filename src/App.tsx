import { useEffect, useState } from 'react'
import { useAuth } from './auth-context'
import { AuthProvider } from './auth-provider'
import { ChangePinDialog } from './components/ChangePinDialog'
import { CloseShiftDialog } from './components/CloseShiftDialog'
import { ChartsView } from './components/ChartsView'
import { DaySummaryView } from './components/DaySummaryView'
import { LandingPage } from './components/LandingPage'
import { LanguageSelect } from './components/LanguageSelect'
import { LoginScreen } from './components/LoginScreen'
import { PoweredByNiva } from './components/PoweredByNiva'
import { I18nProvider } from './i18n-provider'
import { useI18n, useT } from './i18n-context'
import { OpenShiftDialog } from './components/OpenShiftDialog'
import { PosView } from './components/PosView'
import { ProductsView } from './components/ProductsView'
import { AuditView } from './components/AuditView'
import { InventoryView } from './components/InventoryView'
import { ReportsMenu } from './components/ReportsMenu'
import { ReportsView } from './components/ReportsView'
import { RenewalReminderDialog } from './components/RenewalReminderDialog'
import { SubscribeDialog } from './components/SubscribeDialog'
import { SalesView } from './components/SalesView'
import { SettingsGearButton, SettingsView } from './components/SettingsView'
import { LoadingScreen } from './components/LoadingScreen'
import { SetupScreen } from './components/SetupScreen'
import { ShiftsView } from './components/ShiftsView'
import { goToPublicRoute, parsePublicRoute, type PublicRoute } from './lib/app-route'
import { cn } from './lib/cn'
import { roleLabel } from './lib/auth'
import { parseBillingReturnSearch, syncMercadoPagoSubscription } from './lib/billing'
import { subscriptionEndsSummary } from './lib/entitlements'
import { formatDate, formatMoney } from './lib/format'
import { useSettings } from './settings-context'
import { SettingsProvider } from './settings-provider'
import { ShiftProvider } from './shift-provider'
import { useShift } from './shift-context'
import { StoreProvider } from './store'
import { useStore } from './store-context'
import { useCanAccess } from './use-can-access'
import { useEntitlements } from './use-entitlements'

type Screen =
  | 'caja'
  | 'hoy'
  | 'graficos'
  | 'reportes'
  | 'auditoria'
  | 'productos'
  | 'inventario'
  | 'ventas'
  | 'turnos'
  | 'config'

const NAV_IDS: Exclude<Screen, 'config' | 'hoy' | 'graficos' | 'reportes' | 'inventario'>[] = [
  'caja',
  'productos',
  'ventas',
  'turnos',
]

function Shell() {
  const auth = useAuth()
  const t = useT()
  const { lang } = useI18n()
  const canAccess = useCanAccess()
  const entitlements = useEntitlements()
  const store = useStore()
  const shift = useShift()
  const { status: settingsStatus, settings, brandInitial } = useSettings()
  const navItems = NAV_IDS.map((id) => ({ id, label: t(`nav.${id}`) }))
  const [screen, setScreen] = useState<Screen>('caja')
  const [opening, setOpening] = useState(false)
  const [closing, setClosing] = useState(false)
  const [changingPin, setChangingPin] = useState(false)
  const [subscribing, setSubscribing] = useState(false)
  const [renewalOpen, setRenewalOpen] = useState(false)
  // "Más tarde" solo vale en esta sesión: al volver a loguear se muestra de nuevo.
  const [renewalDismissed, setRenewalDismissed] = useState(false)
  type BillingReturnStatus = 'confirming' | 'pending' | 'confirmed' | 'failed'
  const [billingReturn, setBillingReturn] = useState<
    { status: BillingReturnStatus; message?: string } | null
  >(null)
  const billingReturnNotice =
    billingReturn == null
      ? null
      : billingReturn.status === 'confirming'
        ? t('billing.confirmPay')
        : billingReturn.status === 'confirmed'
          ? t('billing.payConfirmed')
          : billingReturn.status === 'pending'
            ? t('billing.payPending')
            : (billingReturn.message ?? t('billing.confirmFailed'))
  const refreshAuth = auth.refresh

  const cashShiftsEnabled = settings.cashShiftsEnabled
  const canTurnos = cashShiftsEnabled && canAccess('turnos')
  const canInventario = canAccess('inventario')
  const canAudit = auth.isAdmin && entitlements.can('audit')
  const accessExpired = entitlements.subscriptionExpired
  const needsPaidPlan = !entitlements.isPro
  const subscriptionDaysLeft = entitlements.subscriptionDaysLeft
  const trialDaysLeft = entitlements.trialDaysLeft
  const subscriptionEndsToday =
    entitlements.isPro && subscriptionDaysLeft != null && subscriptionDaysLeft === 0
  const subscriptionDueSoon =
    entitlements.isPro &&
    subscriptionDaysLeft != null &&
    subscriptionDaysLeft >= 0 &&
    subscriptionDaysLeft <= 1
  const trialDueSoon =
    entitlements.isTrial && trialDaysLeft != null && trialDaysLeft >= 0 && trialDaysLeft <= 1
  const showRenewalReminder =
    Boolean(auth.business?.id) &&
    (accessExpired || ((subscriptionDueSoon || trialDueSoon) && !renewalDismissed))
  const shellReady = store.status === 'ready' && settingsStatus === 'ready'
  const reportsActive =
    screen === 'hoy' || screen === 'graficos' || screen === 'reportes' || screen === 'auditoria'
  const proChipAlert = accessExpired || subscriptionEndsToday
  const renewalKind = entitlements.isTrial || (accessExpired && !entitlements.subscriptionEndsAt)
    ? 'trial'
    : 'subscription'
  const renewalDaysLeft = accessExpired
    ? -1
    : renewalKind === 'trial'
      ? (trialDaysLeft ?? 0)
      : (subscriptionDaysLeft ?? 0)
  const proChipTitle = entitlements.isTrial
    ? trialDaysLeft == null
      ? t('nav.trialPro')
      : trialDaysLeft === 0
        ? t('nav.trialEndsToday')
        : t('nav.trialDays', { n: trialDaysLeft })
    : (subscriptionEndsSummary(entitlements.subscriptionEndsAt, formatDate, t) ?? t('nav.planPro'))

  useEffect(() => {
    if (!shellReady) return
    if (billingReturnNotice) return
    if (showRenewalReminder || accessExpired) setRenewalOpen(true)
  }, [shellReady, showRenewalReminder, accessExpired, billingReturnNotice])

  useEffect(() => {
    if (!shellReady) return
    const { isReturn, preapprovalId } = parseBillingReturnSearch(window.location.search)
    if (!isReturn) return

    let cancelled = false
    setBillingReturn({ status: 'confirming' })
    setRenewalOpen(false)

    const clearReturnParams = () => {
      const fixed = window.location.search
        .replace(/^\?/, '')
        .replace(/\?preapproval_id=/gi, '&preapproval_id=')
      const nextParams = new URLSearchParams(fixed)
      nextParams.delete('billing')
      nextParams.delete('preapproval_id')
      nextParams.delete('preapprovalId')
      const next = nextParams.toString()
      window.history.replaceState(
        {},
        '',
        `${window.location.pathname}${next ? `?${next}` : ''}${window.location.hash}`,
      )
    }

    const confirm = async () => {
      if (preapprovalId) {
        const synced = await syncMercadoPagoSubscription(preapprovalId)
        if (cancelled) return
        if (!synced.ok) {
          setBillingReturn({
            status: 'failed',
            message: synced.error ?? t('billing.confirmFailed'),
          })
        }
      }

      for (let attempt = 0; attempt < 5; attempt += 1) {
        try {
          await refreshAuth()
        } catch {
          // ignore
        }
        if (cancelled) return
        await new Promise((resolve) => window.setTimeout(resolve, 700))
        if (cancelled) return
      }

      if (cancelled) return
      clearReturnParams()
      setRenewalDismissed(true)
      setRenewalOpen(false)
      setBillingReturn((current) =>
        current?.status === 'confirmed' ? current : { status: 'pending' },
      )
      window.setTimeout(() => {
        if (!cancelled) setBillingReturn(null)
      }, 8000)
    }

    void confirm()
    return () => {
      cancelled = true
    }
  }, [shellReady, refreshAuth, t])

  useEffect(() => {
    if (billingReturn?.status !== 'confirming') return
    if (!entitlements.isPro || accessExpired) return
    setRenewalOpen(false)
    setRenewalDismissed(true)
    setBillingReturn({ status: 'confirmed' })
    const timeoutId = window.setTimeout(() => setBillingReturn(null), 5000)
    return () => window.clearTimeout(timeoutId)
  }, [billingReturn?.status, entitlements.isPro, accessExpired])

  useEffect(() => {
    if (screen === 'caja' && !canAccess('caja')) {
      const fallback = canAccess('ventas')
        ? 'ventas'
        : canAccess('productos')
          ? 'productos'
          : canAccess('reportes')
            ? 'hoy'
            : canAccess('config')
              ? 'config'
              : 'caja'
      setScreen(fallback)
      return
    }
    if (screen === 'productos' && !canAccess('productos')) setScreen(canAccess('caja') ? 'caja' : 'ventas')
    if (screen === 'inventario' && !canAccess('inventario')) setScreen(canAccess('caja') ? 'caja' : 'ventas')
    if (screen === 'ventas' && !canAccess('ventas')) setScreen(canAccess('caja') ? 'caja' : 'productos')
    if (
      (screen === 'hoy' || screen === 'graficos' || screen === 'reportes') &&
      !canAccess('reportes')
    ) {
      setScreen(canAccess('caja') ? 'caja' : 'ventas')
    }
    if (screen === 'auditoria' && !canAudit) {
      setScreen(canAccess('reportes') ? 'hoy' : canAccess('caja') ? 'caja' : 'ventas')
    }
    if (screen === 'config' && !canAccess('config')) setScreen(canAccess('caja') ? 'caja' : 'ventas')
    if (screen === 'turnos' && !canTurnos) setScreen(canAccess('caja') ? 'caja' : 'ventas')
  }, [auth.isAdmin, canAccess, canAudit, canTurnos, screen])

  if (!shellReady) {
    return <SetupScreen />
  }

  if (
    cashShiftsEnabled &&
    shift.status === 'error' &&
    shift.error?.includes('005_cash_shifts')
  ) {
    return (
      <SetupScreen authMode="error" authError={shift.error} onRetry={() => void shift.refresh()} />
    )
  }

  const visibleNav = navItems.filter((item) => {
    if (item.id === 'caja') return canAccess('caja')
    if (item.id === 'productos') return canAccess('productos')
    if (item.id === 'ventas') return canAccess('ventas')
    if (item.id === 'turnos') return canTurnos
    return true
  })

  return (
    <div className="flex h-full min-h-dvh flex-col bg-paper max-md:h-auto max-md:min-h-dvh">
      <header className="flex flex-wrap items-center gap-3 bg-ink px-4 py-2.5 text-cream">
        <div className="mr-auto flex min-w-0 items-center gap-2.5">
          <span
            className="grid size-[34px] shrink-0 place-items-center rounded-[9px] bg-brand text-sm font-bold text-white"
            aria-hidden="true"
          >
            {brandInitial}
          </span>
          <p className="flex min-w-0 flex-col leading-tight">
            <strong className="truncate text-base tracking-tight">{settings.businessName}</strong>
            <span className="truncate text-xs text-cream/70">
              {store.busy
                ? t('common.saving')
                : auth.staff
                  ? `${auth.staff.name} · ${roleLabel(auth.staff.role, lang)}${
                      auth.business ? ` · ${auth.business.code}` : ''
                    }`
                  : settings.tagline}
            </span>
          </p>
          {needsPaidPlan ? (
            <button
              type="button"
              className="shrink-0 rounded-full border border-cream/15 bg-white/5 px-2.5 py-1 text-[11px] font-medium tracking-wide text-cream/70 transition-colors hover:bg-white/10 hover:text-cream"
              title={accessExpired ? t('nav.subscribeHint') : t('nav.viewPlans')}
              onClick={() => {
                if (accessExpired) setRenewalOpen(true)
                else setSubscribing(true)
              }}
            >
              {accessExpired
                ? t('nav.expired')
                : entitlements.isTrial
                  ? trialDaysLeft == null
                    ? t('nav.trial')
                    : trialDaysLeft === 0
                      ? t('nav.trialToday')
                      : t('nav.trialDays', { n: trialDaysLeft })
                  : entitlements.statusLabel}
            </button>
          ) : proChipAlert ? (
            <button
              type="button"
              className="relative shrink-0 rounded-full border border-cream/15 bg-white/5 px-2.5 py-1 text-[11px] font-medium tracking-wide text-cream/70 transition-colors hover:bg-white/10 hover:text-cream"
              title={proChipTitle}
              aria-label={accessExpired ? t('nav.expiredAria') : t('nav.dueTodayAria')}
              onClick={() => setRenewalOpen(true)}
            >
              {t('nav.pro')}
              <span
                className="pointer-events-none absolute -top-1 -right-1 grid size-3.5 place-items-center rounded-full bg-red-600 text-[9px] font-bold leading-none text-white"
                aria-hidden="true"
              >
                !
              </span>
            </button>
          ) : (
            <span
              className="shrink-0 rounded-full border border-cream/15 bg-white/5 px-2.5 py-1 text-[11px] font-medium tracking-wide text-cream/70"
              title={proChipTitle}
            >
              {t('nav.pro')}
            </span>
          )}
        </div>
        <nav className="flex flex-wrap items-center gap-1 rounded-full bg-black/20 p-1" aria-label={t('nav.sections')}>
          {visibleNav
            .filter((item) => item.id !== 'turnos')
            .map((item) => (
              <NavButton
                key={item.id}
                label={item.label}
                current={screen === item.id}
                onClick={() => setScreen(item.id)}
              />
            ))}
          {canAccess('reportes') && (
            <ReportsMenu
              active={reportsActive}
              current={
                screen === 'hoy' ||
                screen === 'graficos' ||
                screen === 'reportes' ||
                screen === 'auditoria'
                  ? screen
                  : null
              }
              showAudit={canAudit}
              onSelect={setScreen}
            />
          )}
          {canInventario && (
            <NavButton
              label={t('nav.inventario')}
              current={screen === 'inventario'}
              onClick={() => setScreen('inventario')}
            />
          )}
          {visibleNav
            .filter((item) => item.id === 'turnos')
            .map((item) => (
              <NavButton
                key={item.id}
                label={item.label}
                current={screen === item.id}
                onClick={() => setScreen(item.id)}
              />
            ))}
        </nav>
        {canTurnos &&
          (shift.isOpen && shift.current ? (
            <button
              type="button"
              className="rounded-xl bg-brand/30 px-3 py-2 text-sm font-semibold text-cream transition-colors hover:bg-brand/40"
              disabled={shift.busy}
              onClick={() => setClosing(true)}
              title={t('nav.closeShift')}
            >
              {t('nav.shiftCash', { money: formatMoney(shift.current.expectedCash) })}
            </button>
          ) : (
            <button
              type="button"
              className="rounded-xl bg-amber/20 px-3 py-2 text-sm font-semibold text-cream transition-colors hover:bg-amber/30"
              disabled={shift.busy || shift.status === 'loading'}
              onClick={() => setOpening(true)}
            >
              {t('nav.openShift')}
            </button>
          ))}
        {canAccess('config') && (
          <SettingsGearButton active={screen === 'config'} onClick={() => setScreen('config')} />
        )}
        <LanguageSelect tone="onDark" className="shrink-0" />
        {auth.staff?.role === 'cajero' && (
          <button
            type="button"
            className="rounded-xl px-3 py-2 text-sm text-cream/80 transition-colors hover:bg-white/10"
            disabled={auth.busy}
            onClick={() => setChangingPin(true)}
          >
            {t('nav.myPassword')}
          </button>
        )}
        <button
          type="button"
          className="rounded-xl px-3 py-2 text-sm text-cream/80 transition-colors hover:bg-white/10"
          disabled={auth.busy}
          onClick={() => void auth.logout()}
        >
          {t('nav.logout')}
        </button>
      </header>
      {billingReturnNotice && (
        <div
          className="border-b border-brand/30 bg-brand-soft px-4 py-2 text-sm text-brand-dark"
          role="status"
        >
          {billingReturnNotice}
        </div>
      )}
      {(store.isOffline || store.pendingCount > 0) && (
        <div className="flex flex-wrap items-center gap-2 border-b border-amber/30 bg-amber-soft px-4 py-2 text-sm text-amber">
          <span className="min-w-0 flex-1">
            {store.isOffline ? t('offline.offline') : t('offline.online')}
            {store.pendingCount > 0
              ? t('offline.pendingSales', { n: store.pendingCount })
              : t('offline.cachedCatalog')}
          </span>
          {store.pendingCount > 0 && (
            <button
              type="button"
              className="rounded-lg border border-amber/40 bg-white px-3 py-1.5 text-sm font-semibold text-amber disabled:opacity-55"
              disabled={store.syncingPending || store.busy}
              onClick={() => void store.syncPending()}
            >
              {store.syncingPending ? t('offline.syncing') : t('offline.syncNow')}
            </button>
          )}
        </div>
      )}
      <main className="flex min-h-0 flex-1 flex-col overflow-auto p-4 max-md:overflow-visible">
        {screen === 'caja' && canAccess('caja') && (
          <PosView
            onRequestOpenShift={canTurnos ? () => setOpening(true) : undefined}
          />
        )}
        {screen === 'hoy' && canAccess('reportes') && <DaySummaryView />}
        {screen === 'graficos' && canAccess('reportes') && <ChartsView />}
        {screen === 'reportes' && canAccess('reportes') && <ReportsView />}
        {screen === 'auditoria' && canAudit && <AuditView />}
        {screen === 'productos' && canAccess('productos') && <ProductsView />}
        {screen === 'inventario' && canInventario && <InventoryView />}
        {screen === 'ventas' && canAccess('ventas') && <SalesView />}
        {screen === 'turnos' && canTurnos && <ShiftsView />}
        {screen === 'config' && canAccess('config') && <SettingsView />}
      </main>
      <footer className="no-print shrink-0 border-t border-line/70 bg-paper">
        <PoweredByNiva variant="bar" />
      </footer>

      {canTurnos && opening && <OpenShiftDialog onClose={() => setOpening(false)} />}
      {canTurnos && closing && shift.current && (
        <CloseShiftDialog shift={shift.current} onClose={() => setClosing(false)} />
      )}
      {changingPin && <ChangePinDialog onClose={() => setChangingPin(false)} />}
      {subscribing && needsPaidPlan && !accessExpired && (
        <SubscribeDialog onClose={() => setSubscribing(false)} />
      )}
      {(renewalOpen || accessExpired) && (accessExpired || subscriptionDueSoon || trialDueSoon) && (
        <RenewalReminderDialog
          daysLeft={renewalDaysLeft}
          kind={renewalKind}
          locked={accessExpired}
          onClose={() => {
            if (accessExpired) return
            setRenewalDismissed(true)
            setRenewalOpen(false)
          }}
          onRenew={() => {
            if (accessExpired) return
            setRenewalDismissed(true)
          }}
          onLogout={() => void auth.logout()}
        />
      )}
    </div>
  )
}

function NavButton({
  label,
  current,
  onClick,
}: {
  label: string
  current: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-current={current ? 'page' : undefined}
      onClick={onClick}
      className={cn(
        'rounded-full px-3.5 py-2 text-sm transition-colors',
        current ? 'bg-cream font-semibold text-ink' : 'text-cream/80 hover:bg-white/5',
      )}
    >
      {label}
    </button>
  )
}

function AuthenticatedApp() {
  return (
    <SettingsProvider>
      <StoreProvider>
        <ShiftProvider>
          <Shell />
        </ShiftProvider>
      </StoreProvider>
    </SettingsProvider>
  )
}

function AuthGateLoading() {
  return <LoadingScreen />
}

function AuthGate() {
  const auth = useAuth()
  const [publicRoute, setPublicRoute] = useState<PublicRoute>(() => parsePublicRoute())

  useEffect(() => {
    const sync = () => setPublicRoute(parsePublicRoute())
    window.addEventListener('popstate', sync)
    return () => window.removeEventListener('popstate', sync)
  }, [])

  if (auth.status === 'missing-config' || auth.status === 'needs-migration' || auth.status === 'error') {
    return <SetupScreen authMode={auth.status} authError={auth.error} onRetry={() => void auth.refresh()} />
  }

  if (auth.status === 'loading') {
    return <AuthGateLoading />
  }

  if (auth.status === 'needs-login') {
    if (publicRoute === 'landing') {
      return (
        <LandingPage
          onEnter={(options) => {
            goToPublicRoute('app', options)
            setPublicRoute('app')
          }}
        />
      )
    }
    return (
      <LoginScreen
        onBackToLanding={() => {
          goToPublicRoute('landing')
          setPublicRoute('landing')
        }}
      />
    )
  }

  return <AuthenticatedApp />
}

function AppI18n({ children }: { children: React.ReactNode }) {
  const auth = useAuth()
  return (
    <I18nProvider sessionLanguage={auth.status === 'ready' ? auth.staff?.uiLanguage : null}>
      {children}
    </I18nProvider>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <AppI18n>
        <AuthGate />
      </AppI18n>
    </AuthProvider>
  )
}
