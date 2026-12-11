import { useMemo, useState } from 'react'
import { useI18n, useT } from '../i18n-context'
import { DateRangeBar } from './DateRangeBar'
import { ExportFormatButton } from './ExportFormatButton'
import { buildSalesSummary } from '../lib/day-summary'
import { presetDateRange, type DateRange, type DateRangePreset } from '../lib/date-range'
import { exportDaySummary } from '../lib/export-reports'
import { formatMoney, stockLabel } from '../lib/format'
import { cn } from '../lib/cn'
import { panel } from '../lib/ui'
import { useStore } from '../store-context'
import { useEntitlements } from '../use-entitlements'

export function DaySummaryView() {
  const t = useT()
  const { lang } = useI18n()
  const { sales, products } = useStore()
  const entitlements = useEntitlements()
  const canExport = entitlements.can('export')
  const [range, setRange] = useState<DateRange>(() => presetDateRange('today'))
  const [activePreset, setActivePreset] = useState<DateRangePreset | null>('today')
  const summary = useMemo(() => buildSalesSummary(sales, products, range), [sales, products, range])
  const [notice, setNotice] = useState<string | null>(null)

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">{t('reports.summary')}</h1>
          <p className="text-sm capitalize text-muted">{summary.dateLabel}</p>
        </div>
        {canExport ? (
          <ExportFormatButton
            label={t('reports.export')}
            variant="ghost"
            onExport={(format) => {
              exportDaySummary(sales, products, format, range)
              setNotice(
                format === 'csv'
                  ? t('reports.exportedSummaryCsv')
                  : format === 'excel'
                    ? t('reports.exportedSummaryExcel')
                    : t('reports.exportedSummaryPdf'),
              )
            }}
          />
        ) : (
          <p className="text-sm text-muted">{entitlements.upgradeMessage('export')}</p>
        )}
      </div>

      <DateRangeBar
        value={range}
        activePreset={activePreset}
        onChange={setRange}
        onPresetChange={setActivePreset}
      />

      {notice && (
        <p className="rounded-[10px] bg-brand-soft px-2.5 py-2 text-brand-dark" role="status">
          {notice}
        </p>
      )}

      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <StatCard label={t('reports.tickets')} value={String(summary.ticketCount)} />
        <StatCard label={t('reports.items')} value={String(summary.itemCount)} />
        <StatCard label={t('reports.totalCharged')} value={formatMoney(summary.salesTotal)} />
        <StatCard
          label={t('reports.avgTicket')}
          value={summary.ticketCount === 0 ? '—' : formatMoney(summary.averageTicket)}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <section className={panel('flex flex-col gap-3 p-4')}>
          <h2 className="font-bold">{t('reports.byPayment')}</h2>
          {summary.payments.length === 0 ? (
            <p className="text-sm text-muted">{t('reports.noPaymentsInPeriod')}</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {summary.payments.map((row) => (
                <li key={row.method} className="flex flex-col gap-1.5">
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span>
                      {row.label}
                      <span className="text-muted"> · {row.count}</span>
                    </span>
                    <strong className="tabular-nums">{formatMoney(row.total)}</strong>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-paper">
                    <div
                      className="h-full rounded-full bg-brand"
                      style={{ width: `${Math.max(4, Math.round(row.share * 100))}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={panel('flex flex-col gap-3 p-4')}>
          <h2 className="font-bold">{t('reports.topSold')}</h2>
          {summary.topProducts.length === 0 ? (
            <p className="text-sm text-muted">{t('reports.topSoldEmpty')}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {summary.topProducts.map((row, index) => (
                <li
                  key={row.key}
                  className="flex items-center gap-3 rounded-xl border border-line bg-white px-3 py-2.5"
                >
                  <span className="grid size-8 place-items-center rounded-lg bg-brand-soft text-sm font-bold text-brand-dark">
                    {index + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <strong className="block truncate">{row.name}</strong>
                    <span className="text-xs text-muted">
                      {row.quantity} {t('common.unitsShort')} · {row.barcode}
                    </span>
                  </span>
                  <strong className="tabular-nums">{formatMoney(row.total)}</strong>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className={panel('flex flex-col gap-3 p-4')}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-bold">{t('reports.lowStock')}</h2>
          <span className="text-xs text-muted">{t('reports.lowStockNowHint')}</span>
        </div>
        {summary.lowStock.length === 0 ? (
          <p className="text-sm text-muted">{t('reports.noLowStockNow')}</p>
        ) : (
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {summary.lowStock.map((product) => (
              <li
                key={product.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-line bg-white px-3 py-2.5"
              >
                <span className="min-w-0">
                  <strong className="block truncate">{product.name}</strong>
                  <span className="text-xs text-muted">{product.category}</span>
                </span>
                <span
                  className={cn(
                    'rounded-full px-2 py-1 text-xs font-bold whitespace-nowrap',
                    product.stock <= 0 ? 'bg-danger-soft text-danger' : 'bg-amber-soft text-amber',
                  )}
                >
                  {stockLabel(product.stock, product.lowStockThreshold, lang)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <p className={panel('px-3.5 py-3')}>
      <span className="block text-[13px] text-muted">{label}</span>
      <strong className="mt-0.5 block text-2xl tracking-tight tabular-nums">{value}</strong>
    </p>
  )
}
