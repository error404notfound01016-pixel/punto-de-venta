import { useMemo, useState } from 'react'
import { useI18n, useT } from '../i18n-context'
import {
  buildChartsBundle,
  buildPaymentPieSlices,
  donutPath,
  maxChartValue,
  PAYMENT_CHART_COLORS,
  type ChartPoint,
} from '../lib/chart-series'
import {
  formatRangeLabel,
  presetDateRange,
  type DateRange,
  type DateRangePreset,
} from '../lib/date-range'
import { formatMoney } from '../lib/format'
import { cn } from '../lib/cn'
import { panel } from '../lib/ui'
import { useStore } from '../store-context'
import { DateRangeBar } from './DateRangeBar'
import type { PaymentBreakdown, TopProductRow } from '../lib/day-summary'

export function ChartsView() {
  const t = useT()
  const { lang } = useI18n()
  const { sales, products } = useStore()
  const [range, setRange] = useState<DateRange>(() => presetDateRange('7d'))
  const [activePreset, setActivePreset] = useState<DateRangePreset | null>('7d')

  const charts = useMemo(
    () => buildChartsBundle(sales, products, range, lang, t),
    [sales, products, range, lang, t],
  )

  const empty = charts.ticketCount === 0

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto">
      <div>
        <h1 className="text-xl font-bold tracking-tight">{t('charts.title')}</h1>
        <p className="max-w-[52ch] text-sm text-muted">{t('charts.help')}</p>
        <p className="mt-1 text-sm capitalize text-muted">{formatRangeLabel(range)}</p>
      </div>

      <DateRangeBar
        value={range}
        activePreset={activePreset}
        onChange={setRange}
        onPresetChange={setActivePreset}
      />

      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <Stat label={t('reports.tickets')} value={String(charts.ticketCount)} />
        <Stat label={t('reports.items')} value={String(charts.itemCount)} />
        <Stat label={t('reports.totalCharged')} value={formatMoney(charts.salesTotal)} />
        <Stat
          label={t('reports.avgTicket')}
          value={charts.ticketCount === 0 ? '—' : formatMoney(charts.averageTicket)}
        />
      </div>

      {empty ? (
        <p className={panel('px-4 py-8 text-center text-sm text-muted')}>{t('charts.empty')}</p>
      ) : (
        <>
          <section className={panel('flex flex-col gap-3 p-4')}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="font-bold">
                  {charts.granularity === 'hour'
                    ? t('charts.salesByHour')
                    : t('charts.salesByDay')}
                </h2>
                <p className="text-xs text-muted">
                  {charts.granularity === 'hour'
                    ? t('charts.salesByHourHelp')
                    : t('charts.salesByDayHelp')}
                </p>
              </div>
              {charts.peak && (
                <p className="text-sm text-muted">
                  {t('charts.peak')}:{' '}
                  <strong className="text-ink">
                    {charts.peak.label} · {formatMoney(charts.peak.total)}
                  </strong>
                </p>
              )}
            </div>
            <ColumnChart points={charts.points} />
          </section>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <section className={panel('flex flex-col gap-3 p-4')}>
              <div>
                <h2 className="font-bold">{t('charts.byPayment')}</h2>
                <p className="text-xs text-muted">{t('charts.byPaymentHelp')}</p>
              </div>
              <PaymentDonut payments={charts.payments} total={charts.salesTotal} />
            </section>

            <section className={panel('flex flex-col gap-3 p-4')}>
              <div>
                <h2 className="font-bold">{t('charts.topProducts')}</h2>
                <p className="text-xs text-muted">{t('charts.topProductsHelp')}</p>
              </div>
              <HorizontalBars products={charts.topProducts} />
            </section>
          </div>
        </>
      )}
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <p className={panel('px-3.5 py-3')}>
      <span className="block text-[13px] text-muted">{label}</span>
      <strong className="mt-0.5 block text-2xl tracking-tight tabular-nums">{value}</strong>
    </p>
  )
}

const COLUMN_CHART_HEIGHT = 180

function ColumnChart({ points }: { points: ChartPoint[] }) {
  const t = useT()
  const max = maxChartValue(points)
  const dense = points.length > 14

  return (
    <div className="flex flex-col gap-2">
      <div
        className="flex items-end gap-1 border-b border-line pb-0 sm:gap-1.5"
        style={{ height: COLUMN_CHART_HEIGHT }}
      >
        {points.map((point) => {
          const px =
            point.total > 0
              ? Math.max(8, Math.round((point.total / max) * (COLUMN_CHART_HEIGHT - 8)))
              : 2
          return (
            <div
              key={point.key}
              className="group relative flex h-full min-w-0 flex-1 flex-col items-center justify-end"
              title={`${point.label}: ${formatMoney(point.total)} · ${point.tickets} ${t('charts.ticketsShort')}`}
            >
              <span className="pointer-events-none absolute bottom-[calc(100%+6px)] z-10 hidden whitespace-nowrap rounded-lg bg-ink px-2 py-1 text-[11px] text-cream group-hover:block">
                {formatMoney(point.total)}
                <span className="text-cream/70">
                  {' '}
                  · {point.tickets} {t('charts.ticketsShort')}
                </span>
              </span>
              <div
                className={cn(
                  'w-full max-w-[2.75rem] rounded-t-md transition-[height] duration-500 ease-out',
                  point.total > 0 ? 'bg-brand' : 'bg-line',
                )}
                style={{ height: px }}
              />
            </div>
          )
        })}
      </div>
      <div className="flex gap-1 sm:gap-1.5">
        {points.map((point) => (
          <span
            key={`${point.key}-label`}
            className={cn(
              'min-w-0 flex-1 truncate text-center text-[10px] text-muted sm:text-xs',
              dense && 'tracking-tight',
            )}
          >
            {point.shortLabel}
          </span>
        ))}
      </div>
    </div>
  )
}

function PaymentDonut({
  payments,
  total,
}: {
  payments: PaymentBreakdown[]
  total: number
}) {
  const t = useT()
  const slices = buildPaymentPieSlices(payments)
  if (slices.length === 0 || total <= 0) {
    return <p className="text-sm text-muted">{t('reports.noPaymentsInPeriod')}</p>
  }

  const size = 168
  const cx = size / 2
  const cy = size / 2
  const outerR = 76
  const innerR = 44

  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          role="img"
          aria-label={t('charts.byPayment')}
        >
          {slices.length === 1 ? (
            <>
              <circle cx={cx} cy={cy} r={outerR} fill={slices[0].color} />
              <circle cx={cx} cy={cy} r={innerR} className="fill-card" />
            </>
          ) : (
            slices.map((slice) => (
              <path
                key={slice.method}
                d={donutPath(cx, cy, outerR, innerR, slice.startAngle, slice.endAngle)}
                fill={slice.color}
              />
            ))
          )}
        </svg>
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <span className="px-2 text-center">
            <strong className="block text-sm tabular-nums">{formatMoney(total)}</strong>
            <span className="text-[11px] text-muted">{t('charts.total')}</span>
          </span>
        </div>
      </div>
      <ul className="flex w-full flex-col gap-2.5">
        {payments.map((row) => (
          <li key={row.method} className="flex items-center gap-2.5 text-sm">
            <span
              className="size-2.5 shrink-0 rounded-full"
              style={{ background: PAYMENT_CHART_COLORS[row.method] }}
              aria-hidden="true"
            />
            <span className="min-w-0 flex-1 truncate">
              {row.label}
              <span className="text-muted">
                {' '}
                · {Math.round(row.share * 100)}% · {row.count}
              </span>
            </span>
            <strong className="tabular-nums">{formatMoney(row.total)}</strong>
          </li>
        ))}
      </ul>
    </div>
  )
}

function HorizontalBars({ products }: { products: TopProductRow[] }) {
  const t = useT()
  if (products.length === 0) {
    return <p className="text-sm text-muted">{t('reports.topSoldEmpty')}</p>
  }
  const maxQty = Math.max(...products.map((row) => row.quantity), 1)

  return (
    <ul className="flex flex-col gap-3">
      {products.map((row, index) => {
        const width = Math.max(6, Math.round((row.quantity / maxQty) * 100))
        return (
          <li key={row.key} className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="min-w-0 truncate">
                <span className="mr-1.5 tabular-nums text-muted">{index + 1}.</span>
                {row.name}
              </span>
              <span className="shrink-0 tabular-nums text-muted">
                {row.quantity} {t('common.unitsShort')} · {formatMoney(row.total)}
              </span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-paper">
              <div
                className="h-full rounded-full bg-brand transition-[width] duration-500 ease-out"
                style={{ width: `${width}%` }}
              />
            </div>
          </li>
        )
      })}
    </ul>
  )
}
