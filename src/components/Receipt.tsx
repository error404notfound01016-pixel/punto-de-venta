import { useI18n, useT } from '../i18n-context'
import { formatDateTime, formatMoney, itemCountLabel, ticketNumber } from '../lib/format'
import { localizeReceiptFooter } from '../lib/settings'
import { useSettings } from '../settings-context'
import { getPaymentLabel, type Sale } from '../types'

export function Receipt({ sale }: { sale: Sale }) {
  const t = useT()
  const { lang } = useI18n()
  const { settings } = useSettings()
  const count = sale.items.reduce((sum, item) => sum + item.quantity, 0)
  const voided = sale.status === 'voided'
  const hasDiscount = sale.discountAmount > 0

  return (
    <article className="receipt rounded-2xl border border-line bg-card p-4">
      <header className="border-b border-dashed border-line pb-2.5 text-center">
        <p className="text-xs font-medium tracking-[0.14em] text-muted uppercase">
          {settings.businessName}
        </p>
        {settings.tagline && (
          <p className="mt-0.5 text-[11px] text-muted">{settings.tagline}</p>
        )}
        <h3 className="mt-1 text-xl font-bold">
          {t('pos.ticket')} {ticketNumber(sale.number)}
        </h3>
        <p className="text-xs text-muted">{formatDateTime(sale.createdAt)}</p>
        {sale.syncStatus === 'pending' && (
          <p className="mt-2 text-sm font-bold tracking-[0.08em] text-amber uppercase">
            {t('receipt.pendingSync')}
          </p>
        )}
        {voided && (
          <p className="mt-2 text-sm font-bold tracking-[0.08em] text-danger uppercase">
            {t('sales.voided')}
          </p>
        )}
      </header>
      <ul className="py-2.5">
        {sale.items.map((item) => (
          <li key={item.productId} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 py-1.5">
            <span className="col-span-2 font-semibold">{item.name}</span>
            <span className="text-[13px] text-muted">
              {item.quantity} × {formatMoney(item.unitPrice)}
            </span>
            <strong className="tabular-nums">{formatMoney(item.unitPrice * item.quantity)}</strong>
          </li>
        ))}
      </ul>
      {hasDiscount && (
        <>
          <p className="flex items-baseline justify-between border-t border-dashed border-line pt-2.5 text-[13px]">
            <span>{t('common.subtotal')}</span>
            <span className="tabular-nums">{formatMoney(sale.subtotal)}</span>
          </p>
          <p className="mt-1 flex items-baseline justify-between text-[13px]">
            <span>
              {t('common.discount')}
              {sale.discountPercent != null && sale.discountPercent > 0
                ? ` (${sale.discountPercent}%)`
                : ''}
            </span>
            <span className="tabular-nums">−{formatMoney(sale.discountAmount)}</span>
          </p>
        </>
      )}
      <p
        className={
          hasDiscount
            ? 'mb-2 mt-1.5 flex items-baseline justify-between border-t border-dashed border-line pt-2.5'
            : 'mb-2 flex items-baseline justify-between border-t border-dashed border-line pt-2.5'
        }
      >
        <span className="flex flex-col">
          {t('common.total')}
          <small className="text-xs text-muted">{itemCountLabel(count, lang)}</small>
        </span>
        <strong className="text-lg tabular-nums">{formatMoney(sale.total)}</strong>
      </p>
      <p>
        {t('receipt.payment')} {getPaymentLabel(sale.paymentMethod, t)}
      </p>
      {sale.paymentMethod === 'efectivo' && (
        <>
          <p>
            {t('receipt.received')} {formatMoney(sale.amountReceived ?? 0)}
          </p>
          <p>
            {t('receipt.change')} {formatMoney(sale.change ?? 0)}
          </p>
        </>
      )}
      {voided && (
        <div className="receipt-void mt-2.5 rounded-[10px] bg-danger-soft px-2.5 py-2 text-sm text-danger">
          <p className="font-semibold">{t('receipt.voided')}</p>
          {sale.voidedAt && <p>{formatDateTime(sale.voidedAt)}</p>}
          {sale.voidReason && (
            <p>
              {t('receipt.reason')}
              {sale.voidReason}
            </p>
          )}
        </div>
      )}
      <p className="mt-3 text-center text-xs text-muted">
        {localizeReceiptFooter(settings.receiptFooter, t)}
      </p>
    </article>
  )
}
