import { useCallback, useEffect, useState } from 'react'
import { useT } from '../i18n-context'
import { DateRangeBar } from './DateRangeBar'
import { ExportFormatButton } from './ExportFormatButton'
import {
  exportDayItems,
  exportDaySummary,
  exportDayTickets,
  exportLowStock,
  exportShift,
} from '../lib/export-reports'
import type { ExportFormat } from '../lib/export-formats'
import { presetDateRange, type DateRange, type DateRangePreset } from '../lib/date-range'
import { formatDateTime, formatMoney } from '../lib/format'
import { listShifts } from '../lib/shift-api'
import type { CashShift } from '../lib/shift'
import { btnGhost, panel } from '../lib/ui'
import { useSettings } from '../settings-context'
import { useShift } from '../shift-context'
import { useStore } from '../store-context'
import { useEntitlements } from '../use-entitlements'

export function ReportsView() {
  const t = useT()
  const { sales, products } = useStore()
  const { settings } = useSettings()
  const { current, isOpen } = useShift()
  const entitlements = useEntitlements()
  const canExport = entitlements.can('export')
  const [range, setRange] = useState<DateRange>(() => presetDateRange('today'))
  const [activePreset, setActivePreset] = useState<DateRangePreset | null>('today')
  const [shifts, setShifts] = useState<CashShift[]>([])
  const [selectedShiftId, setSelectedShiftId] = useState<string>('')
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loadingShifts, setLoadingShifts] = useState(false)

  const loadShifts = useCallback(async () => {
    if (!settings.cashShiftsEnabled) return
    setLoadingShifts(true)
    setError(null)
    try {
      const rows = await listShifts(30)
      setShifts(rows)
      setSelectedShiftId((currentId) => currentId || rows[0]?.id || '')
    } catch (err) {
      setError(err instanceof Error ? err.message : t('reports.loadShiftsFailed'))
    } finally {
      setLoadingShifts(false)
    }
  }, [settings.cashShiftsEnabled, t])

  useEffect(() => {
    void loadShifts()
  }, [loadShifts])

  const runExport = (
    action: (format: ExportFormat) => number,
    format: ExportFormat,
    emptyMessage: string,
    okMessage: (count: number) => string,
  ) => {
    if (!canExport) {
      setNotice(null)
      setError(entitlements.upgradeMessage('export'))
      return
    }
    try {
      const count = action(format)
      setError(null)
      setNotice(count === 0 ? emptyMessage : okMessage(count))
    } catch (err) {
      setNotice(null)
      setError(err instanceof Error ? err.message : t('reports.exportFailed'))
    }
  }

  const selectedShift =
    shifts.find((shift) => shift.id === selectedShiftId) ??
    (isOpen && current?.id === selectedShiftId ? current : null) ??
    null

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto">
      <div>
        <h1 className="text-xl font-bold tracking-tight">{t('reports.exportTitle')}</h1>
        <p className="max-w-[54ch] text-sm text-muted">{t('reports.exportHelp')}</p>
      </div>

      <DateRangeBar
        value={range}
        activePreset={activePreset}
        onChange={setRange}
        onPresetChange={setActivePreset}
      />

      {!canExport && (
        <p className="rounded-[10px] bg-amber-soft px-2.5 py-2 text-sm text-amber" role="status">
          {entitlements.upgradeMessage('export')} {t('billing.checkPlan')}
        </p>
      )}

      {notice && (
        <p className="rounded-[10px] bg-brand-soft px-2.5 py-2 text-brand-dark" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="rounded-[10px] bg-danger-soft px-2.5 py-2 text-danger" role="alert">
          {error}
        </p>
      )}

      <section className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <ExportCard
          title={t('reports.ticketsCard')}
          description={t('reports.ticketsDesc')}
          downloadLabel={t('common.download')}
          onExport={(format) =>
            runExport(
              (fmt) => exportDayTickets(sales, fmt, range),
              format,
              t('reports.noTicketsInPeriod'),
              (count) =>
                t('reports.exportedTickets', { count, plural: count === 1 ? '' : 's' }),
            )
          }
        />
        <ExportCard
          title={t('reports.itemsCard')}
          description={t('reports.itemsDesc')}
          downloadLabel={t('common.download')}
          onExport={(format) =>
            runExport(
              (fmt) => exportDayItems(sales, fmt, range),
              format,
              t('reports.noItemsInPeriod'),
              (count) =>
                t('reports.exportedItemLines', { count, plural: count === 1 ? '' : 's' }),
            )
          }
        />
        <ExportCard
          title={t('reports.summaryCard')}
          description={t('reports.summaryDesc')}
          downloadLabel={t('common.download')}
          onExport={(format) =>
            runExport(
              (fmt) => exportDaySummary(sales, products, fmt, range),
              format,
              t('reports.summaryExportedEmpty'),
              () => t('reports.summaryExported'),
            )
          }
        />
        <ExportCard
          title={t('reports.lowStockCard')}
          description={t('reports.lowStockDesc')}
          downloadLabel={t('common.download')}
          onExport={(format) =>
            runExport(
              (fmt) => exportLowStock(products, fmt),
              format,
              t('reports.noLowStockProducts'),
              (count) =>
                t('reports.exportedLowStock', { count, plural: count === 1 ? '' : 's' }),
            )
          }
        />
      </section>

      {settings.cashShiftsEnabled && (
        <section className={panel('flex flex-col gap-3 p-4')}>
          <div>
            <h2 className="font-bold tracking-tight">{t('reports.shiftCard')}</h2>
            <p className="text-sm text-muted">{t('reports.shiftHelp')}</p>
          </div>

          <div className="flex flex-wrap items-end gap-2">
            <label className="flex min-w-[220px] flex-1 flex-col gap-1.5 text-[13px] text-muted">
              {t('shifts.title')}
              <select
                value={selectedShiftId}
                onChange={(event) => setSelectedShiftId(event.target.value)}
                className="rounded-xl border border-line bg-white px-3 py-2.5 text-sm text-ink"
                disabled={loadingShifts}
              >
                {shifts.length === 0 && <option value="">{t('reports.noShifts')}</option>}
                {shifts.map((shift) => (
                  <option key={shift.id} value={shift.id}>
                    {shift.status === 'open' ? t('shifts.statusOpen') : t('shifts.statusClosed')} ·{' '}
                    {formatDateTime(shift.openedAt)}
                    {shift.closedAt ? ` → ${formatDateTime(shift.closedAt)}` : ''} ·{' '}
                    {formatMoney(shift.totals.salesTotal)}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className={btnGhost()}
              disabled={loadingShifts}
              onClick={() => void loadShifts()}
            >
              {t('common.update')}
            </button>
            <ExportFormatButton
              label={t('reports.downloadShift')}
              disabled={!selectedShift}
              onExport={(format) => {
                if (!selectedShift) return
                runExport(
                  (fmt) => exportShift(selectedShift, sales, fmt),
                  format,
                  t('reports.shiftExportedEmpty'),
                  (count) =>
                    t('reports.shiftExported', { count, plural: count === 1 ? '' : 's' }),
                )
              }}
            />
          </div>
        </section>
      )}
    </div>
  )
}

function ExportCard({
  title,
  description,
  downloadLabel,
  onExport,
}: {
  title: string
  description: string
  downloadLabel: string
  onExport: (format: ExportFormat) => void
}) {
  return (
    <article className={panel('flex flex-col gap-3 p-4')}>
      <div>
        <h2 className="font-bold tracking-tight">{title}</h2>
        <p className="mt-1 text-sm text-muted">{description}</p>
      </div>
      <ExportFormatButton label={downloadLabel} onExport={onExport} />
    </article>
  )
}
