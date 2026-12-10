import { useCallback, useEffect, useState } from 'react'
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
      setError(err instanceof Error ? err.message : 'No se pudieron cargar los turnos')
    } finally {
      setLoadingShifts(false)
    }
  }, [settings.cashShiftsEnabled])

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
      setError(err instanceof Error ? err.message : 'No se pudo exportar')
    }
  }

  const selectedShift =
    shifts.find((shift) => shift.id === selectedShiftId) ??
    (isOpen && current?.id === selectedShiftId ? current : null) ??
    null

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto">
      <div>
        <h1 className="text-xl font-bold tracking-tight">Exportar reportes</h1>
        <p className="max-w-[54ch] text-sm text-muted">
          Elegí el período y el formato al descargar: CSV, Excel o PDF.
        </p>
      </div>

      <DateRangeBar
        value={range}
        activePreset={activePreset}
        onChange={setRange}
        onPresetChange={setActivePreset}
      />

      {!canExport && (
        <p className="rounded-[10px] bg-amber-soft px-2.5 py-2 text-sm text-amber" role="status">
          {entitlements.upgradeMessage('export')} Revisá Configuración → Plan.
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
          title="Tickets"
          description="Un renglón por venta del período: total, pago, descuento y estado de sync."
          onExport={(format) =>
            runExport(
              (fmt) => exportDayTickets(sales, fmt, range),
              format,
              'No hay tickets en este período.',
              (count) => `Se exportaron ${count} ticket${count === 1 ? '' : 's'}.`,
            )
          }
        />
        <ExportCard
          title="Ítems vendidos"
          description="Detalle de productos vendidos en el período (ticket, cantidad y precios)."
          onExport={(format) =>
            runExport(
              (fmt) => exportDayItems(sales, fmt, range),
              format,
              'No hay ítems en este período.',
              (count) => `Se exportaron ${count} línea${count === 1 ? '' : 's'} de ítems.`,
            )
          }
        />
        <ExportCard
          title="Resumen"
          description="Totales, medios de pago, más vendidos y stock bajo en un solo archivo."
          onExport={(format) =>
            runExport(
              (fmt) => exportDaySummary(sales, products, fmt, range),
              format,
              'Resumen exportado (sin movimientos en el período).',
              () => 'Resumen exportado.',
            )
          }
        />
        <ExportCard
          title="Stock bajo"
          description="Catálogo filtrado por umbral de stock bajo de cada producto."
          onExport={(format) =>
            runExport(
              (fmt) => exportLowStock(products, fmt),
              format,
              'No hay productos en stock bajo.',
              (count) => `Se exportaron ${count} producto${count === 1 ? '' : 's'} en stock bajo.`,
            )
          }
        />
      </section>

      {settings.cashShiftsEnabled && (
        <section className={panel('flex flex-col gap-3 p-4')}>
          <div>
            <h2 className="font-bold tracking-tight">Turno / caja</h2>
            <p className="text-sm text-muted">
              Incluye totales del turno y el detalle de tickets asociados.
            </p>
          </div>

          <div className="flex flex-wrap items-end gap-2">
            <label className="flex min-w-[220px] flex-1 flex-col gap-1.5 text-[13px] text-muted">
              Turno
              <select
                value={selectedShiftId}
                onChange={(event) => setSelectedShiftId(event.target.value)}
                className="rounded-xl border border-line bg-white px-3 py-2.5 text-sm text-ink"
                disabled={loadingShifts}
              >
                {shifts.length === 0 && <option value="">Sin turnos</option>}
                {shifts.map((shift) => (
                  <option key={shift.id} value={shift.id}>
                    {shift.status === 'open' ? 'Abierto' : 'Cerrado'} ·{' '}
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
              Actualizar
            </button>
            <ExportFormatButton
              label="Descargar turno"
              disabled={!selectedShift}
              onExport={(format) => {
                if (!selectedShift) return
                runExport(
                  (fmt) => exportShift(selectedShift, sales, fmt),
                  format,
                  'Turno exportado (sin tickets vinculados en esta caja).',
                  (count) => `Turno exportado con ${count} ticket${count === 1 ? '' : 's'}.`,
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
  onExport,
}: {
  title: string
  description: string
  onExport: (format: ExportFormat) => void
}) {
  return (
    <article className={panel('flex flex-col gap-3 p-4')}>
      <div>
        <h2 className="font-bold tracking-tight">{title}</h2>
        <p className="mt-1 text-sm text-muted">{description}</p>
      </div>
      <ExportFormatButton label="Descargar" onExport={onExport} />
    </article>
  )
}
