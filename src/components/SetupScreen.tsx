import { LoadingScreen } from './LoadingScreen'
import { btnPrimary, panel } from '../lib/ui'
import { useSettings } from '../settings-context'
import { useStore } from '../store-context'

type AuthMode = 'missing-config' | 'needs-migration' | 'error'

type SetupScreenProps = {
  authMode?: AuthMode
  authError?: string | null
  onRetry?: () => void
}

export function SetupScreen({ authMode, authError, onRetry }: SetupScreenProps = {}) {
  if (authMode) {
    return <AuthSetupScreen mode={authMode} error={authError} onRetry={onRetry} />
  }
  return <DataSetupScreen />
}

function AuthSetupScreen({
  mode,
  error,
  onRetry,
}: {
  mode: AuthMode
  error?: string | null
  onRetry?: () => void
}) {
  if (mode === 'missing-config') {
    return (
      <div className="grid min-h-dvh place-items-center p-6">
        <div className={panel('flex w-full max-w-[560px] flex-col gap-3 p-7')}>
          <p className="text-xs font-bold tracking-[0.12em] text-muted uppercase">Configuración</p>
          <h1 className="text-[28px] font-bold tracking-tight">Falta conectar Supabase</h1>
          <MigrationSteps includeEnv />
        </div>
      </div>
    )
  }

  return (
    <div className="grid min-h-dvh place-items-center p-6">
      <div className={panel('flex w-full max-w-[560px] flex-col gap-3 p-7')}>
        <p className="text-xs font-bold tracking-[0.12em] text-muted uppercase">
          {mode === 'needs-migration' ? 'Migración' : 'Error'}
        </p>
        <h1 className="text-[28px] font-bold tracking-tight">
          {mode === 'needs-migration' ? 'Falta la migración multi-negocio' : 'No se pudo validar la sesión'}
        </h1>
        {error && (
          <p className="rounded-[10px] bg-danger-soft px-2.5 py-2 text-danger" role="alert">
            {error}
          </p>
        )}
        <p>
          En el SQL Editor de Supabase ejecutá{' '}
          <code className="rounded-md bg-paper px-1.5 py-0.5 font-mono text-[0.92em]">
            supabase/migrations/012_businesses.sql
          </code>
          .
        </p>
        <MigrationSteps />
        {onRetry && (
          <button type="button" className={btnPrimary('self-start')} onClick={onRetry}>
            Reintentar
          </button>
        )}
      </div>
    </div>
  )
}

function DataSetupScreen() {
  const store = useStore()
  const settings = useSettings()

  const missingConfig = store.status === 'missing-config' || settings.status === 'missing-config'
  const loading = store.status === 'loading' || settings.status === 'loading'
  const error = store.status === 'error' ? store.error : settings.status === 'error' ? settings.error : null
  const busy = store.busy || settings.busy

  const retry = () => {
    void Promise.all([
      store.status === 'error' ? store.refresh() : Promise.resolve(),
      settings.status === 'error' ? settings.refresh() : Promise.resolve(),
    ])
  }

  if (loading && !error) {
    return <LoadingScreen label="Cargando…" />
  }

  if (missingConfig) {
    return (
      <div className="grid min-h-dvh place-items-center p-6">
        <div className={panel('flex w-full max-w-[560px] flex-col gap-3 p-7')}>
          <p className="text-xs font-bold tracking-[0.12em] text-muted uppercase">Configuración</p>
          <h1 className="text-[28px] font-bold tracking-tight">Falta conectar Supabase</h1>
          <MigrationSteps includeEnv />
        </div>
      </div>
    )
  }

  return (
    <div className="grid min-h-dvh place-items-center p-6">
      <div className={panel('flex w-full max-w-[560px] flex-col gap-3 p-7')}>
        <p className="text-xs font-bold tracking-[0.12em] text-muted uppercase">Error</p>
        <h1 className="text-[28px] font-bold tracking-tight">No se pudo hablar con la base</h1>
        <p className="rounded-[10px] bg-danger-soft px-2.5 py-2 text-danger" role="alert">
          {error ?? 'Error desconocido'}
        </p>
        <MigrationSteps />
        <button type="button" className={btnPrimary('self-start')} disabled={busy} onClick={retry}>
          Reintentar
        </button>
      </div>
    </div>
  )
}

function MigrationSteps({ includeEnv = false }: { includeEnv?: boolean }) {
  return (
    <>
      <ol className="flex list-decimal flex-col gap-2 pl-5 text-ink">
        <li>
          En <strong>SQL Editor</strong>, ejecutá en orden:
          <ul className="mt-2 list-disc pl-5 text-sm">
            <li>
              <code className="rounded-md bg-paper px-1.5 py-0.5 font-mono text-[0.92em]">001_init.sql</code>
            </li>
            <li>
              <code className="rounded-md bg-paper px-1.5 py-0.5 font-mono text-[0.92em]">002_settings.sql</code>
            </li>
            <li>
              <code className="rounded-md bg-paper px-1.5 py-0.5 font-mono text-[0.92em]">
                003_product_low_stock.sql
              </code>
            </li>
            <li>
              <code className="rounded-md bg-paper px-1.5 py-0.5 font-mono text-[0.92em]">004_staff_auth.sql</code>
            </li>
            <li>
              <code className="rounded-md bg-paper px-1.5 py-0.5 font-mono text-[0.92em]">
                004b_fix_pgcrypto.sql
              </code>{' '}
              (si hace falta)
            </li>
            <li>
              <code className="rounded-md bg-paper px-1.5 py-0.5 font-mono text-[0.92em]">005_cash_shifts.sql</code>
            </li>
            <li>
              <code className="rounded-md bg-paper px-1.5 py-0.5 font-mono text-[0.92em]">
                006_cash_shifts_setting.sql
              </code>
            </li>
            <li>
              <code className="rounded-md bg-paper px-1.5 py-0.5 font-mono text-[0.92em]">007_void_sales.sql</code>
            </li>
            <li>
              <code className="rounded-md bg-paper px-1.5 py-0.5 font-mono text-[0.92em]">
                008_stock_movements.sql
              </code>
            </li>
            <li>
              <code className="rounded-md bg-paper px-1.5 py-0.5 font-mono text-[0.92em]">
                009_ticket_discounts.sql
              </code>
            </li>
            <li>
              <code className="rounded-md bg-paper px-1.5 py-0.5 font-mono text-[0.92em]">
                010_inventory.sql
              </code>
            </li>
            <li>
              <code className="rounded-md bg-paper px-1.5 py-0.5 font-mono text-[0.92em]">
                011_checkout_idempotency.sql
              </code>
            </li>
            <li>
              <code className="rounded-md bg-paper px-1.5 py-0.5 font-mono text-[0.92em]">
                012_businesses.sql
              </code>
            </li>
            <li>
              <code className="rounded-md bg-paper px-1.5 py-0.5 font-mono text-[0.92em]">
                013_pin_reset_email.sql
              </code>
            </li>
            <li>
              <code className="rounded-md bg-paper px-1.5 py-0.5 font-mono text-[0.92em]">
                014_cashier_permissions.sql
              </code>
            </li>
            <li>
              <code className="rounded-md bg-paper px-1.5 py-0.5 font-mono text-[0.92em]">
                015_business_recovery_email.sql
              </code>
            </li>
            <li>
              <code className="rounded-md bg-paper px-1.5 py-0.5 font-mono text-[0.92em]">
                016_change_own_pin.sql
              </code>
            </li>
            <li>
              <code className="rounded-md bg-paper px-1.5 py-0.5 font-mono text-[0.92em]">
                017_audit_events.sql
              </code>
            </li>
            <li>
              <code className="rounded-md bg-paper px-1.5 py-0.5 font-mono text-[0.92em]">
                018_alphanumeric_password.sql
              </code>
            </li>
            <li>
              <code className="rounded-md bg-paper px-1.5 py-0.5 font-mono text-[0.92em]">
                019_billing_entitlements.sql
              </code>
            </li>
            <li>
              <code className="rounded-md bg-paper px-1.5 py-0.5 font-mono text-[0.92em]">
                020_default_settings_off.sql
              </code>
            </li>
            <li>
              <code className="rounded-md bg-paper px-1.5 py-0.5 font-mono text-[0.92em]">
                021_subscription_ends_at.sql
              </code>
            </li>
            <li>
              <code className="rounded-md bg-paper px-1.5 py-0.5 font-mono text-[0.92em]">
                022_block_sales_on_expired_subscription.sql
              </code>
            </li>
            <li>
              <code className="rounded-md bg-paper px-1.5 py-0.5 font-mono text-[0.92em]">
                023_mercadopago_billing.sql
              </code>
            </li>
            <li>
              <code className="rounded-md bg-paper px-1.5 py-0.5 font-mono text-[0.92em]">
                024_trial_pro_only.sql
              </code>
            </li>
            <li>
              <code className="rounded-md bg-paper px-1.5 py-0.5 font-mono text-[0.92em]">seed.sql</code> (opcional)
            </li>
          </ul>
        </li>
        {includeEnv && (
          <>
            <li>
              Copiá <code className="rounded-md bg-paper px-1.5 py-0.5 font-mono text-[0.92em]">.env.example</code> a{' '}
              <code className="rounded-md bg-paper px-1.5 py-0.5 font-mono text-[0.92em]">.env.local</code> y completá
              URL + anon key
            </li>
            <li>
              Reiniciá <code className="rounded-md bg-paper px-1.5 py-0.5 font-mono text-[0.92em]">npm run dev</code>
            </li>
          </>
        )}
      </ol>
      {includeEnv && (
        <p className="text-sm text-muted">
          Las claves están en Project Settings → API. Usá la <strong>anon public</strong>, no la service role.
        </p>
      )}
    </>
  )
}
