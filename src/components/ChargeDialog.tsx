import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react'
import { Receipt } from './Receipt'
import { useAuth } from '../auth-context'
import { useT } from '../i18n-context'
import { computeTicketDiscount, discountNeedsAdminPin, type DiscountMode } from '../lib/discount'
import { cashSuggestions, formatMoney } from '../lib/format'
import { normalizePin } from '../lib/auth'
import { printReceipt } from '../lib/print'
import { useEscape, useScrollLock } from '../lib/useDialog'
import { cn } from '../lib/cn'
import { btnGhost, btnPrimary, chip, fieldInput } from '../lib/ui'
import { useSettings } from '../settings-context'
import { useShift } from '../shift-context'
import { useStore } from '../store-context'
import { useEntitlements } from '../use-entitlements'
import { getPaymentLabel, PAYMENT_METHODS, type PaymentMethod, type Sale } from '../types'

export function ChargeDialog({ onClose }: { onClose: () => void }) {
  const titleId = useId()
  const t = useT()
  const { lines, total: subtotal, checkout, busy } = useStore()
  const { settings } = useSettings()
  const { isAdmin } = useAuth()
  const { subscriptionExpired, sellBlockedMessage } = useEntitlements()
  const { refresh: refreshShift } = useShift()
  const methods = useMemo(
    () => PAYMENT_METHODS.filter((item) => settings.enabledPayments.includes(item.id)),
    [settings.enabledPayments],
  )
  const [method, setMethod] = useState<PaymentMethod | null>(null)
  const [received, setReceived] = useState('')
  const [discountMode, setDiscountMode] = useState<DiscountMode>('percent')
  const [discountRaw, setDiscountRaw] = useState('')
  const [adminPin, setAdminPin] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [sale, setSale] = useState<Sale | null>(null)
  const autoPrintedRef = useRef(false)
  const activeMethod =
    method && methods.some((item) => item.id === method) ? method : (methods[0]?.id ?? 'efectivo')

  useEscape(onClose)
  useScrollLock()

  useEffect(() => {
    if (!sale || !settings.autoPrintReceipt || autoPrintedRef.current) return
    autoPrintedRef.current = true
    printReceipt()
  }, [sale, settings.autoPrintReceipt])

  const discountValue = discountRaw === '' ? 0 : Number(discountRaw)
  const discount = useMemo(
    () =>
      settings.discountsEnabled
        ? computeTicketDiscount(subtotal, discountMode, discountValue)
        : computeTicketDiscount(subtotal, 'percent', 0),
    [discountMode, discountValue, settings.discountsEnabled, subtotal],
  )
  const payable = discount.payable
  const overMax =
    settings.discountsEnabled &&
    discount.discountAmount > 0 &&
    discount.discountPercent > settings.maxDiscountPercent
  const needsPin =
    settings.discountsEnabled &&
    discountNeedsAdminPin(discount.discountPercent, settings.requirePinAbovePercent, isAdmin)
  const receivedAmount = received === '' ? null : Number(received)
  const difference = receivedAmount == null ? null : receivedAmount - payable
  const cashReady = activeMethod !== 'efectivo' || (receivedAmount != null && receivedAmount >= payable)
  const pinReady = !needsPin || adminPin.length >= 4

  const confirm = async () => {
    if (subscriptionExpired) {
      setError(sellBlockedMessage ?? t('billing.sellBlocked'))
      return
    }
    if (!cashReady || !pinReady || busy || overMax) return
    const result = await checkout({
      method: activeMethod,
      received: activeMethod === 'efectivo' ? (receivedAmount ?? undefined) : undefined,
      discountPercent:
        settings.discountsEnabled && discount.discountAmount > 0 && discountMode === 'percent'
          ? discount.rawValue
          : undefined,
      discountAmount:
        settings.discountsEnabled && discount.discountAmount > 0 && discountMode === 'amount'
          ? discount.discountAmount
          : undefined,
      adminPin: needsPin ? adminPin : undefined,
    })
    if (!result.ok) {
      setError(result.error)
      if (result.error.toLowerCase().includes('pin')) setAdminPin('')
      return
    }
    setSale(result.sale)
    setError(null)
    if (settings.cashShiftsEnabled) void refreshShift()
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    void confirm()
  }

  return (
    <div className="fixed inset-0 z-20 grid place-items-center bg-ink/50 p-4">
      <div
        className="max-h-[min(92vh,820px)] w-full max-w-[480px] overflow-auto rounded-2xl border border-line bg-card p-5 shadow-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        {sale ? (
          <>
            <h2 id={titleId} className="no-print text-xl font-bold tracking-tight">
              {sale.syncStatus === 'pending' ? t('charge.soldOffline') : t('charge.sold')}
            </h2>
            {sale.syncStatus === 'pending' && (
              <p className="no-print mt-1 text-sm text-amber">
                {t('charge.syncPendingHelp')}
              </p>
            )}
            <div className="mt-3">
              <Receipt sale={sale} />
            </div>
            <div className="no-print mt-4 flex items-center gap-2.5">
              <button type="button" className={btnGhost()} onClick={() => printReceipt()}>
                {settings.autoPrintReceipt ? t('charge.reprint') : t('charge.print')}
              </button>
              <button type="button" className={btnPrimary('min-h-12 flex-1')} onClick={onClose} autoFocus>
                {t('charge.newSale')}
              </button>
            </div>
          </>
        ) : (
          <form onSubmit={submit}>
            <h2 id={titleId} className="text-xl font-bold tracking-tight">
              {t('charge.title')}
            </h2>
            <ul className="mt-3 flex max-h-45 flex-col gap-1.5 overflow-auto">
              {lines.map((line) => (
                <li key={line.product.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1">
                  <span>
                    {line.quantity} × {line.product.name}
                  </span>
                  <strong className="tabular-nums">{formatMoney(line.subtotal)}</strong>
                </li>
              ))}
            </ul>

            {settings.discountsEnabled && (
              <div className="mt-3.5 flex flex-col gap-2.5 rounded-xl border border-line bg-paper px-3 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[13px] font-semibold text-ink">{t('common.discount')}</span>
                  <div className="flex gap-1.5" role="group" aria-label={t('charge.discountType')}>
                    <button
                      type="button"
                      aria-pressed={discountMode === 'percent'}
                      className={chip(discountMode === 'percent', 'rounded-lg px-2.5 py-1 text-xs font-bold')}
                      onClick={() => {
                        setDiscountMode('percent')
                        setDiscountRaw('')
                      }}
                    >
                      %
                    </button>
                    <button
                      type="button"
                      aria-pressed={discountMode === 'amount'}
                      className={chip(discountMode === 'amount', 'rounded-lg px-2.5 py-1 text-xs font-bold')}
                      onClick={() => {
                        setDiscountMode('amount')
                        setDiscountRaw('')
                      }}
                    >
                      $
                    </button>
                  </div>
                </div>
                <label className="flex flex-col gap-1.5 text-[13px] text-muted">
                  {discountMode === 'percent' ? t('charge.percent') : t('charge.amount')}
                  <input
                    value={discountRaw}
                    onChange={(event) => {
                      const next =
                        discountMode === 'percent'
                          ? event.target.value.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1')
                          : event.target.value.replace(/\D/g, '')
                      setDiscountRaw(next)
                    }}
                    inputMode="decimal"
                    placeholder="0"
                    className={fieldInput()}
                  />
                </label>
                <p className="text-xs text-muted">
                  {t('charge.discountLimits', {
                    max: settings.maxDiscountPercent,
                    pinAbove: settings.requirePinAbovePercent,
                  })}
                </p>
                {discount.discountAmount > 0 && (
                  <p className="flex items-baseline justify-between text-sm">
                    <span>{t('common.discount')}</span>
                    <strong className="tabular-nums">
                      −{formatMoney(discount.discountAmount)}
                      {discount.discountPercent > 0 ? ` (${discount.discountPercent}%)` : ''}
                    </strong>
                  </p>
                )}
                {overMax && (
                  <p className="rounded-[10px] bg-danger-soft px-2.5 py-2 text-sm text-danger" role="alert">
                    {t('charge.discountOverMax', { max: settings.maxDiscountPercent })}
                  </p>
                )}
                {needsPin && (
                  <label className="flex flex-col gap-1.5 text-[13px] text-muted">
                    {t('charge.adminPassword')}
                    <input
                      type="password"
                      value={adminPin}
                      onChange={(event) => setAdminPin(normalizePin(event.target.value))}
                      autoComplete="current-password"
                      maxLength={32}
                      placeholder="••••"
                      className={fieldInput()}
                    />
                  </label>
                )}
              </div>
            )}

            <p className="mt-3 flex items-baseline justify-between border-t border-line pt-2.5">
              <span>{discount.discountAmount > 0 ? t('charge.totalDue') : t('common.total')}</span>
              <strong className="text-[32px] tracking-tight tabular-nums">{formatMoney(payable)}</strong>
            </p>
            {discount.discountAmount > 0 && (
              <p className="text-xs text-muted">
                {t('common.subtotal')} {formatMoney(subtotal)}
              </p>
            )}

            <div className="mt-3.5 grid grid-cols-2 gap-2" role="group" aria-label={t('charge.paymentMethod')}>
              {methods.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={activeMethod === item.id}
                  className={chip(activeMethod === item.id, 'min-h-11.5 rounded-xl font-bold')}
                  onClick={() => setMethod(item.id)}
                >
                  {getPaymentLabel(item.id, t)}
                </button>
              ))}
            </div>
            {activeMethod === 'efectivo' && (
              <div className="mt-3.5 flex flex-col gap-3">
                <label className="flex flex-col gap-1.5 text-[13px] text-muted">
                  {t('charge.amountReceived')}
                  <input
                    value={received}
                    onChange={(event) => setReceived(event.target.value.replace(/\D/g, ''))}
                    inputMode="numeric"
                    autoFocus={!settings.discountsEnabled}
                    placeholder="0"
                    className={fieldInput()}
                  />
                </label>
                <div className="flex flex-wrap gap-2">
                  {cashSuggestions(payable).map((amount) => (
                    <button
                      key={amount}
                      type="button"
                      aria-pressed={received === String(amount)}
                      className={chip(received === String(amount))}
                      onClick={() => setReceived(String(amount))}
                    >
                      {amount === payable
                        ? t('charge.exact', { money: formatMoney(amount) })
                        : formatMoney(amount)}
                    </button>
                  ))}
                </div>
                {difference != null && (
                  <p
                    className={cn(
                      'flex items-baseline justify-between rounded-xl px-3 py-2.5',
                      difference >= 0 ? 'bg-brand-soft text-brand-dark' : 'bg-danger-soft text-danger',
                    )}
                  >
                    <span>{difference >= 0 ? t('charge.change') : t('charge.missing')}</span>
                    <strong className="text-[28px] tabular-nums">{formatMoney(Math.abs(difference))}</strong>
                  </p>
                )}
              </div>
            )}
            {error && (
              <p className="mt-3 rounded-[10px] bg-danger-soft px-2.5 py-2 text-danger" role="alert">
                {error}
              </p>
            )}
            <div className="mt-4 flex items-center gap-2.5">
              <button type="button" className={btnGhost()} disabled={busy} onClick={onClose}>
                {t('common.back')}
              </button>
              <button
                type="submit"
                className={btnPrimary('min-h-12 flex-1')}
                disabled={!cashReady || !pinReady || busy || overMax}
              >
                {busy ? t('charge.charging') : t('pos.chargeAmount', { money: formatMoney(payable) })}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
