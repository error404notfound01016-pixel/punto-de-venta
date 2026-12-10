import { useState } from 'react'
import { Receipt } from './Receipt'
import { VoidSaleDialog } from './VoidSaleDialog'
import { formatDateTime, formatMoney, isToday, itemCountLabel, paymentLabel, ticketNumber } from '../lib/format'
import { printReceipt } from '../lib/print'
import { cn } from '../lib/cn'
import { btnDanger, btnGhost, panel } from '../lib/ui'
import { useShift } from '../shift-context'
import { useStore } from '../store-context'
import { useCanAccess } from '../use-can-access'

export function SalesView() {
  const { sales } = useStore()
  const canAccess = useCanAccess()
  const { refresh: refreshShift } = useShift()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [voiding, setVoiding] = useState(false)
  const ordered = [...sales].sort((a, b) => b.number - a.number)
  const selected = ordered.find((sale) => sale.id === selectedId) ?? ordered[0] ?? null
  const today = ordered.filter((sale) => sale.status !== 'voided' && isToday(sale.createdAt))
  const todayTotal = today.reduce((sum, sale) => sum + sale.total, 0)
  const todayItems = today.reduce(
    (sum, sale) => sum + sale.items.reduce((count, item) => count + item.quantity, 0),
    0,
  )
  const voidedToday = ordered.filter((sale) => sale.status === 'voided' && isToday(sale.createdAt)).length

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div>
        <h1 className="text-xl font-bold tracking-tight">Ventas</h1>
        <p className="text-sm text-muted">Tickets cobrados en este mostrador.</p>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        <p className={panel('px-3.5 py-3')}>
          <span className="block text-[13px] text-muted">Tickets de hoy</span>
          <strong className="mt-0.5 block text-2xl tabular-nums">{today.length}</strong>
          {voidedToday > 0 && (
            <span className="text-xs text-muted">{voidedToday} anulado{voidedToday === 1 ? '' : 's'}</span>
          )}
        </p>
        <p className={panel('px-3.5 py-3')}>
          <span className="block text-[13px] text-muted">Artículos</span>
          <strong className="mt-0.5 block text-2xl tabular-nums">{todayItems}</strong>
        </p>
        <p className={panel('px-3.5 py-3')}>
          <span className="block text-[13px] text-muted">Total de hoy</span>
          <strong className="mt-0.5 block text-2xl tabular-nums">{formatMoney(todayTotal)}</strong>
        </p>
      </div>

      {ordered.length === 0 ? (
        <p className="px-2 py-6 text-muted">Cuando cobres un ticket, va a aparecer acá.</p>
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-1 items-start gap-4 md:grid-cols-[minmax(0,1fr)_400px]">
          <ul className="flex flex-col gap-2 overflow-auto">
            {ordered.map((sale) => {
              const active = selected?.id === sale.id
              const voided = sale.status === 'voided'
              const pending = sale.syncStatus === 'pending'
              return (
                <li key={sale.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(sale.id)}
                    className={cn(
                      'flex w-full items-center gap-2.5 rounded-2xl border px-3.5 py-3 text-left',
                      active
                        ? 'border-brand bg-brand-soft'
                        : 'border-line bg-card hover:border-brand',
                      voided && 'opacity-70',
                      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
                    )}
                  >
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <strong>Ticket {ticketNumber(sale.number)}</strong>
                      <small className="text-xs text-muted">
                        {formatDateTime(sale.createdAt)} · {paymentLabel(sale.paymentMethod)} ·{' '}
                        {itemCountLabel(sale.items.reduce((sum, item) => sum + item.quantity, 0))}
                      </small>
                    </span>
                    {voided ? (
                      <span className="rounded-full bg-danger-soft px-2 py-1 text-xs font-bold whitespace-nowrap text-danger">
                        Anulado
                      </span>
                    ) : pending ? (
                      <span className="rounded-full bg-amber-soft px-2 py-1 text-xs font-bold whitespace-nowrap text-amber">
                        Offline
                      </span>
                    ) : (
                      isToday(sale.createdAt) && (
                        <span className="rounded-full bg-paper px-2 py-1 text-xs font-bold whitespace-nowrap text-muted">
                          Hoy
                        </span>
                      )
                    )}
                    <span className={cn('font-bold tabular-nums', voided && 'line-through text-muted')}>
                      {formatMoney(sale.total)}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
          <aside className="flex flex-col gap-3">
            {selected && (
              <>
                <Receipt sale={selected} />
                {selected.syncStatus === 'pending' && selected.syncError && (
                  <p className="rounded-[10px] bg-danger-soft px-2.5 py-2 text-sm text-danger" role="alert">
                    Sync: {selected.syncError}
                  </p>
                )}
                <div className="no-print flex flex-wrap gap-2">
                  <button type="button" className={btnGhost()} onClick={() => printReceipt()}>
                    Imprimir ticket
                  </button>
                  {canAccess('anularVentas') &&
                    selected.status !== 'voided' &&
                    selected.syncStatus !== 'pending' && (
                    <button type="button" className={btnDanger()} onClick={() => setVoiding(true)}>
                      Anular / devolver
                    </button>
                  )}
                </div>
              </>
            )}
          </aside>
        </div>
      )}

      {voiding && selected && selected.status !== 'voided' && (
        <VoidSaleDialog
          sale={selected}
          onClose={() => setVoiding(false)}
          onVoided={() => {
            void refreshShift()
          }}
        />
      )}
    </div>
  )
}
