import { useEffect, useState } from 'react'
import { useAuth } from './auth-context'
import { AuthProvider } from './auth-provider'
import { ChangePinDialog } from './components/ChangePinDialog'
import { CloseShiftDialog } from './components/CloseShiftDialog'
import { DaySummaryView } from './components/DaySummaryView'
import { LoginScreen } from './components/LoginScreen'
import { OpenShiftDialog } from './components/OpenShiftDialog'
import { PosView } from './components/PosView'
import { ProductsView } from './components/ProductsView'
import { AuditView } from './components/AuditView'
import { ReportsMenu } from './components/ReportsMenu'
import { ReportsView } from './components/ReportsView'
import { SalesView } from './components/SalesView'
import { SettingsGearButton, SettingsView } from './components/SettingsView'
import { LoadingScreen } from './components/LoadingScreen'
import { SetupScreen } from './components/SetupScreen'
import { ShiftsView } from './components/ShiftsView'
import { cn } from './lib/cn'
import { roleLabel } from './lib/auth'
import { formatMoney } from './lib/format'
import { useSettings } from './settings-context'
import { SettingsProvider } from './settings-provider'
import { ShiftProvider } from './shift-provider'
import { useShift } from './shift-context'
import { StoreProvider } from './store'
import { useStore } from './store-context'
import { useCanAccess } from './use-can-access'

type Screen =
  | 'caja'
  | 'hoy'
  | 'reportes'
  | 'auditoria'
  | 'productos'
  | 'inventario'
  | 'ventas'
  | 'turnos'
  | 'config'

const NAV: { id: Exclude<Screen, 'config' | 'hoy' | 'reportes' | 'inventario'>; label: string }[] = [
  { id: 'caja', label: 'Caja' },
  { id: 'productos', label: 'Productos' },
  { id: 'ventas', label: 'Ventas' },
  { id: 'turnos', label: 'Turnos' },
]

function Shell() {
  const auth = useAuth()
  const canAccess = useCanAccess()
  const store = useStore()
  const shift = useShift()
  const { status: settingsStatus, settings, brandInitial } = useSettings()
  const [screen, setScreen] = useState<Screen>('caja')
  const [opening, setOpening] = useState(false)
  const [closing, setClosing] = useState(false)
  const [changingPin, setChangingPin] = useState(false)

  const cashShiftsEnabled = settings.cashShiftsEnabled
  const canTurnos = cashShiftsEnabled && canAccess('turnos')
  const reportsActive = screen === 'hoy' || screen === 'reportes' || screen === 'auditoria'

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
    if ((screen === 'hoy' || screen === 'reportes') && !canAccess('reportes')) {
      setScreen(canAccess('caja') ? 'caja' : 'ventas')
    }
    if (screen === 'auditoria' && !auth.isAdmin) {
      setScreen(canAccess('reportes') ? 'hoy' : canAccess('caja') ? 'caja' : 'ventas')
    }
    if (screen === 'config' && !canAccess('config')) setScreen(canAccess('caja') ? 'caja' : 'ventas')
    if (screen === 'turnos' && !canTurnos) setScreen(canAccess('caja') ? 'caja' : 'ventas')
  }, [auth.isAdmin, canAccess, canTurnos, screen])

  if (store.status !== 'ready' || settingsStatus !== 'ready') {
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

  const visibleNav = NAV.filter((item) => {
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
                ? 'Guardando…'
                : auth.staff
                  ? `${auth.staff.name} · ${roleLabel(auth.staff.role)}${
                      auth.business ? ` · ${auth.business.code}` : ''
                    }`
                  : settings.tagline}
            </span>
          </p>
        </div>
        <nav className="flex flex-wrap items-center gap-1 rounded-full bg-black/20 p-1" aria-label="Secciones">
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
                screen === 'hoy' || screen === 'reportes' || screen === 'auditoria' ? screen : null
              }
              showAudit={auth.isAdmin}
              onSelect={setScreen}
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
              title="Cerrar caja"
            >
              Caja {formatMoney(shift.current.expectedCash)}
            </button>
          ) : (
            <button
              type="button"
              className="rounded-xl bg-amber/20 px-3 py-2 text-sm font-semibold text-cream transition-colors hover:bg-amber/30"
              disabled={shift.busy || shift.status === 'loading'}
              onClick={() => setOpening(true)}
            >
              Abrir caja
            </button>
          ))}
        {canAccess('config') && (
          <SettingsGearButton active={screen === 'config'} onClick={() => setScreen('config')} />
        )}
        {auth.staff?.role === 'cajero' && (
          <button
            type="button"
            className="rounded-xl px-3 py-2 text-sm text-cream/80 transition-colors hover:bg-white/10"
            disabled={auth.busy}
            onClick={() => setChangingPin(true)}
          >
            Mi PIN
          </button>
        )}
        <button
          type="button"
          className="rounded-xl px-3 py-2 text-sm text-cream/80 transition-colors hover:bg-white/10"
          disabled={auth.busy}
          onClick={() => void auth.logout()}
        >
          Salir
        </button>
      </header>
      {(store.isOffline || store.pendingCount > 0) && (
        <div className="flex flex-wrap items-center gap-2 border-b border-amber/30 bg-amber-soft px-4 py-2 text-sm text-amber">
          <span className="min-w-0 flex-1">
            {store.isOffline ? 'Sin conexión' : 'Conexión restablecida'}
            {store.pendingCount > 0
              ? ` · ${store.pendingCount} venta${store.pendingCount === 1 ? '' : 's'} pendiente${store.pendingCount === 1 ? '' : 's'} de sincronizar`
              : ' · trabajando con catálogo en caché'}
          </span>
          {store.pendingCount > 0 && (
            <button
              type="button"
              className="rounded-lg border border-amber/40 bg-white px-3 py-1.5 text-sm font-semibold text-amber disabled:opacity-55"
              disabled={store.syncingPending || store.busy}
              onClick={() => void store.syncPending()}
            >
              {store.syncingPending ? 'Sincronizando…' : 'Sincronizar ahora'}
            </button>
          )}
        </div>
      )}
      <main className="flex min-h-0 flex-1 flex-col p-4 max-md:block">
        {screen === 'caja' && canAccess('caja') && (
          <PosView
            onRequestOpenShift={canTurnos ? () => setOpening(true) : undefined}
          />
        )}
        {screen === 'hoy' && canAccess('reportes') && <DaySummaryView />}
        {screen === 'reportes' && canAccess('reportes') && <ReportsView />}
        {screen === 'auditoria' && auth.isAdmin && <AuditView />}
        {screen === 'productos' && canAccess('productos') && <ProductsView />}
        {screen === 'ventas' && canAccess('ventas') && <SalesView />}
        {screen === 'turnos' && canTurnos && <ShiftsView />}
        {screen === 'config' && canAccess('config') && <SettingsView />}
      </main>

      {canTurnos && opening && <OpenShiftDialog onClose={() => setOpening(false)} />}
      {canTurnos && closing && shift.current && (
        <CloseShiftDialog shift={shift.current} onClose={() => setClosing(false)} />
      )}
      {changingPin && <ChangePinDialog onClose={() => setChangingPin(false)} />}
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

function AuthGate() {
  const auth = useAuth()

  if (auth.status === 'missing-config' || auth.status === 'needs-migration' || auth.status === 'error') {
    return <SetupScreen authMode={auth.status} authError={auth.error} onRetry={() => void auth.refresh()} />
  }

  if (auth.status === 'loading') {
    return <LoadingScreen label="Cargando…" />
  }

  if (auth.status === 'needs-login') {
    return <LoginScreen />
  }

  return <AuthenticatedApp />
}

export default function App() {
  return (
    <AuthProvider>
      <AuthGate />
    </AuthProvider>
  )
}
