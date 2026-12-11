import { useCallback, useEffect, useState } from 'react'
import { useT } from '../i18n-context'
import {
  formatAuditSummary,
  listAuditEvents,
  type AuditAction,
  type AuditEvent,
} from '../lib/audit-api'
import { formatDateTime } from '../lib/format'
import { btnGhost, panel } from '../lib/ui'

const AUDIT_ACTION_KEYS: Record<AuditAction, string> = {
  void_sale: 'audit.voidSale',
  stock_adjust: 'audit.stockAdjust',
  inventory_apply: 'audit.inventory',
  pin_change: 'audit.changedPassword',
  pin_reset: 'audit.pinResetEmail',
}

export function AuditView() {
  const t = useT()
  const [rows, setRows] = useState<AuditEvent[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setRows(await listAuditEvents(150))
    } catch (err) {
      setError(err instanceof Error ? err.message : t('audit.loadFailed'))
      setRows([])
    } finally {
      setLoading(false)
    }
  }, [t])

  useEffect(() => {
    void load()
  }, [load])

  const actionLabel = (action: string) => {
    const key = AUDIT_ACTION_KEYS[action as AuditAction]
    return key ? t(key) : action
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">{t('audit.title')}</h1>
          <p className="max-w-[52ch] text-sm text-muted">{t('audit.help')}</p>
        </div>
        <button type="button" className={btnGhost()} disabled={loading} onClick={() => void load()}>
          {t('common.update')}
        </button>
      </div>

      {error && (
        <p className="rounded-[10px] bg-danger-soft px-2.5 py-2 text-danger" role="alert">
          {error}
        </p>
      )}

      <div className={panel('flex min-h-0 flex-1 flex-col overflow-auto')}>
        {loading ? (
          <p className="p-4 text-sm text-muted">{t('audit.loading')}</p>
        ) : rows.length === 0 ? (
          <p className="p-4 text-sm text-muted">{t('audit.empty')}</p>
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((event) => (
              <li key={event.id} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-start sm:gap-4">
                <time
                  className="shrink-0 text-sm tabular-nums text-muted sm:w-[9.5rem]"
                  dateTime={event.createdAt}
                >
                  {formatDateTime(event.createdAt)}
                </time>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <strong className="text-sm">{actionLabel(event.action)}</strong>
                    <span className="text-sm text-muted">{event.staffName || '—'}</span>
                  </div>
                  <p className="text-sm text-ink/90">{formatAuditSummary(event, t)}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
