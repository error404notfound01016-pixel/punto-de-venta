import { useEffect, useId, useState, type FormEvent } from 'react'
import { useT } from '../i18n-context'
import { formatDateTime } from '../lib/format'
import { STOCK_MOVEMENT_KINDS, type StockMovement, type StockMovementKind } from '../lib/stock'
import { fetchStockMovements } from '../lib/stock-api'
import { useEscape, useScrollLock } from '../lib/useDialog'
import { cn } from '../lib/cn'
import { btnGhost, btnPrimary, chip, fieldInput, fieldLabel } from '../lib/ui'
import { useStore } from '../store-context'
import type { Product } from '../types'

function kindLabelKey(kind: StockMovementKind): string {
  return kind === 'entrada' ? 'stock.entry' : 'stock.waste'
}

export function AdjustStockDialog({
  product,
  onClose,
}: {
  product: Product
  onClose: () => void
}) {
  const t = useT()
  const titleId = useId()
  const { adjustStock, busy, products } = useStore()
  const current = products.find((item) => item.id === product.id) ?? product
  const [kind, setKind] = useState<StockMovementKind>('entrada')
  const [quantity, setQuantity] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [movements, setMovements] = useState<StockMovement[]>([])
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [historyLoading, setHistoryLoading] = useState(true)

  useEscape(onClose)
  useScrollLock()

  const loadHistory = () => {
    setHistoryLoading(true)
    void fetchStockMovements({ productId: product.id, limit: 20 })
      .then((rows) => {
        setMovements(rows)
        setHistoryError(null)
      })
      .catch((err: unknown) => {
        setHistoryError(err instanceof Error ? err.message : t('adjustStock.historyLoadFailed'))
      })
      .finally(() => setHistoryLoading(false))
  }

  useEffect(() => {
    let cancelled = false
    setHistoryLoading(true)
    void fetchStockMovements({ productId: product.id, limit: 20 })
      .then((rows) => {
        if (cancelled) return
        setMovements(rows)
        setHistoryError(null)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setHistoryError(err instanceof Error ? err.message : t('adjustStock.historyLoadFailed'))
      })
      .finally(() => {
        if (!cancelled) setHistoryLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [product.id])

  const qty = quantity === '' ? null : Number(quantity)
  const projected =
    qty != null && Number.isInteger(qty) && qty > 0
      ? kind === 'entrada'
        ? current.stock + qty
        : current.stock - qty
      : null

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    if (qty == null || !Number.isInteger(qty) || qty <= 0) {
      setError(t('adjustStock.qtyInvalid'))
      return
    }
    if (kind === 'merma' && reason.trim().length < 3) {
      setError(t('voidSale.reasonShort'))
      return
    }
    if (kind === 'merma' && qty > current.stock) {
      setError(t('adjustStock.notEnoughStock', { stock: current.stock }))
      return
    }
    setError(null)
    void adjustStock({
      productId: product.id,
      kind,
      quantity: qty,
      reason: reason.trim() || undefined,
    }).then((result) => {
      if (!result.ok) {
        setError(result.error)
        return
      }
      setQuantity('')
      setReason('')
      setError(null)
      loadHistory()
    })
  }

  return (
    <div className="fixed inset-0 z-30 grid place-items-center bg-ink/50 p-4">
      <div
        className="flex max-h-[min(92vh,820px)] w-full max-w-[520px] flex-col overflow-hidden rounded-2xl border border-line bg-card shadow-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <form className="flex min-h-0 flex-1 flex-col overflow-auto p-5" onSubmit={submit}>
          <h2 id={titleId} className="text-xl font-bold tracking-tight">
            {t('adjustStock.title')}
          </h2>
          <p className="mt-1 text-sm text-muted">
            <strong className="text-ink">{current.name}</strong>
            <span className="mx-1">·</span>
            {current.barcode}
            <span className="mx-1">·</span>
            {t('adjustStock.current')} <strong className="tabular-nums text-ink">{current.stock}</strong>
          </p>

          <div className="mt-4 grid grid-cols-2 gap-2" role="group" aria-label={t('adjustStock.type')}>
            {STOCK_MOVEMENT_KINDS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={kind === item.id}
                className={chip(kind === item.id, 'min-h-11 rounded-xl font-bold')}
                onClick={() => setKind(item.id)}
              >
                {t(kindLabelKey(item.id))}
              </button>
            ))}
          </div>

          <label className={fieldLabel('mt-3.5')}>
            {t('adjustStock.qty')}
            <input
              value={quantity}
              onChange={(event) => setQuantity(event.target.value.replace(/\D/g, ''))}
              inputMode="numeric"
              autoFocus
              placeholder="0"
              className={fieldInput()}
            />
          </label>

          <label className={fieldLabel('mt-3')}>
            {t('adjustStock.reasonOptional')}
            <input
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={200}
              className={fieldInput()}
              placeholder={
                kind === 'merma'
                  ? t('adjustStock.reasonPlaceholderWaste')
                  : t('adjustStock.reasonPlaceholderEntry')
              }
            />
          </label>

          {projected != null && (
            <p
              className={cn(
                'mt-3 flex items-baseline justify-between rounded-xl px-3 py-2.5',
                projected < 0 ? 'bg-danger-soft text-danger' : 'bg-brand-soft text-brand-dark',
              )}
            >
              <span>{t('adjustStock.after')}</span>
              <strong className="text-[28px] tabular-nums">{projected}</strong>
            </p>
          )}

          {error && (
            <p className="mt-3 rounded-[10px] bg-danger-soft px-2.5 py-2 text-danger" role="alert">
              {error}
            </p>
          )}

          <div className="mt-4 flex gap-2">
            <button type="button" className={btnGhost()} disabled={busy} onClick={onClose}>
              {t('common.close')}
            </button>
            <button type="submit" className={btnPrimary('min-h-12 flex-1')} disabled={busy}>
              {busy
                ? t('common.saving')
                : kind === 'entrada'
                  ? t('adjustStock.registerEntry')
                  : t('adjustStock.registerWaste')}
            </button>
          </div>

          <div className="mt-5 border-t border-line pt-4">
            <h3 className="text-sm font-bold tracking-tight">{t('adjustStock.history')}</h3>
            {historyLoading ? (
              <p className="mt-2 text-sm text-muted">{t('common.loading')}</p>
            ) : historyError ? (
              <p className="mt-2 rounded-[10px] bg-danger-soft px-2.5 py-2 text-sm text-danger" role="alert">
                {historyError}
              </p>
            ) : movements.length === 0 ? (
              <p className="mt-2 text-sm text-muted">{t('adjustStock.historyEmpty')}</p>
            ) : (
              <ul className="mt-2 flex flex-col gap-2">
                {movements.map((row) => (
                  <li
                    key={row.id}
                    className="rounded-xl border border-line bg-paper px-3 py-2.5 text-sm"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <strong>
                        {row.source === 'inventario'
                          ? t('stock.inventory')
                          : t(kindLabelKey(row.kind))}{' '}
                        · {row.quantity}
                      </strong>
                      <span className="tabular-nums text-muted">
                        {row.stockBefore} → {row.stockAfter}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-muted">
                      {formatDateTime(row.createdAt)}
                      {row.createdBy.name ? ` · ${row.createdBy.name}` : ''}
                    </p>
                    {row.reason && <p className="mt-1 text-[13px]">{row.reason}</p>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </form>
      </div>
    </div>
  )
}
