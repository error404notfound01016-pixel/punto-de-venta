import { useId, useState, type FormEvent } from 'react'
import { useT } from '../i18n-context'
import { formatMoney, formatDateTime } from '../lib/format'
import type { CashShift } from '../lib/shift'
import { useEscape, useScrollLock } from '../lib/useDialog'
import { btnGhost, btnPrimary, fieldInput, fieldLabel } from '../lib/ui'
import { useShift } from '../shift-context'

export function CloseShiftDialog({
  shift,
  onClose,
  onClosed,
}: {
  shift: CashShift
  onClose: () => void
  onClosed?: (closed: CashShift) => void
}) {
  const t = useT()
  const titleId = useId()
  const { close, busy } = useShift()
  const [raw, setRaw] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<CashShift | null>(null)

  useEscape(onClose)
  useScrollLock()

  const counted = raw.trim() === '' ? null : Number(raw.trim().replace(',', '.'))
  const previewDifference =
    counted != null && Number.isFinite(counted) ? counted - shift.expectedCash : null

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    const normalized = raw.trim().replace(',', '.')
    if (!/^\d+(\.\d{1,2})?$/.test(normalized)) {
      setError(t('closeShift.invalidCounted'))
      return
    }
    setError(null)
    void close(Number(normalized), notes)
      .then((closed) => {
        setDone(closed)
        onClosed?.(closed)
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : t('closeShift.closeFailed'))
      })
  }

  return (
    <div className="fixed inset-0 z-20 grid place-items-center bg-ink/50 p-4">
      <div
        className="max-h-[min(92vh,820px)] w-full max-w-[480px] overflow-auto rounded-2xl border border-line bg-card p-5 shadow-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        {done ? (
          <>
            <h2 id={titleId} className="text-xl font-bold tracking-tight">
              {t('closeShift.closed')}
            </h2>
            <ShiftSummary shift={done} />
            <button type="button" className={btnPrimary('mt-4 min-h-12 w-full')} onClick={onClose}>
              {t('common.done')}
            </button>
          </>
        ) : (
          <form onSubmit={submit}>
            <h2 id={titleId} className="text-xl font-bold tracking-tight">
              {t('closeShift.title')}
            </h2>
            <p className="mt-1 text-sm text-muted">{t('closeShift.help')}</p>

            <ShiftSummary shift={shift} className="mt-4" />

            <label className={fieldLabel('mt-4')}>
              {t('closeShift.counted')}
              <input
                value={raw}
                onChange={(event) => setRaw(event.target.value)}
                inputMode="decimal"
                autoFocus
                className={fieldInput()}
                placeholder={String(Math.round(shift.expectedCash))}
              />
            </label>
            {previewDifference != null && Number.isFinite(previewDifference) && (
              <p
                className={
                  previewDifference === 0
                    ? 'mt-1 text-sm text-brand-dark'
                    : previewDifference > 0
                      ? 'mt-1 text-sm text-brand-dark'
                      : 'mt-1 text-sm text-danger'
                }
              >
                {t('closeShift.estimatedDiff')}{' '}
                {previewDifference === 0
                  ? t('shifts.balanced')
                  : `${previewDifference > 0 ? '+' : ''}${formatMoney(previewDifference)}`}
              </p>
            )}

            <label className={fieldLabel('mt-3')}>
              {t('closeShift.noteOptional')}
              <input
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                maxLength={160}
                className={fieldInput()}
                placeholder={t('closeShift.notePlaceholder')}
              />
            </label>

            {error && (
              <p className="mt-3 rounded-[10px] bg-danger-soft px-2.5 py-2 text-danger" role="alert">
                {error}
              </p>
            )}

            <div className="mt-4 flex gap-2">
              <button type="button" className={btnGhost()} disabled={busy} onClick={onClose}>
                {t('common.cancel')}
              </button>
              <button type="submit" className={btnPrimary('min-h-12 flex-1')} disabled={busy}>
                {busy ? t('closeShift.closing') : t('closeShift.title')}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}

export function ShiftSummary({ shift, className }: { shift: CashShift; className?: string }) {
  const t = useT()
  const difference = shift.cashDifference
  return (
    <div className={className ?? ''}>
      <dl className="grid grid-cols-2 gap-2 rounded-2xl border border-line bg-paper p-3 text-sm">
        <div>
          <dt className="text-muted">{t('closeShift.opening')}</dt>
          <dd className="font-semibold">{formatDateTime(shift.openedAt)}</dd>
          <dd className="text-xs text-muted">{shift.openedBy.name}</dd>
        </div>
        <div>
          <dt className="text-muted">{t('openShift.cashStart')}</dt>
          <dd className="font-semibold tabular-nums">{formatMoney(shift.openingCash)}</dd>
        </div>
        <div>
          <dt className="text-muted">{t('closeShift.sales')}</dt>
          <dd className="font-semibold tabular-nums">
            {shift.totals.salesCount} · {formatMoney(shift.totals.salesTotal)}
          </dd>
        </div>
        <div>
          <dt className="text-muted">{t('closeShift.cashOnly')}</dt>
          <dd className="font-semibold tabular-nums">{formatMoney(shift.totals.efectivo)}</dd>
        </div>
        <div>
          <dt className="text-muted">{t('payment.debit')}</dt>
          <dd className="tabular-nums">{formatMoney(shift.totals.debito)}</dd>
        </div>
        <div>
          <dt className="text-muted">{t('payment.credit')}</dt>
          <dd className="tabular-nums">{formatMoney(shift.totals.credito)}</dd>
        </div>
        <div>
          <dt className="text-muted">{t('payment.transfer')}</dt>
          <dd className="tabular-nums">{formatMoney(shift.totals.transferencia)}</dd>
        </div>
        <div>
          <dt className="text-muted">{t('closeShift.expected')}</dt>
          <dd className="font-semibold tabular-nums">{formatMoney(shift.expectedCash)}</dd>
        </div>
        {shift.status === 'closed' && shift.closingCash != null && (
          <>
            <div>
              <dt className="text-muted">{t('closeShift.countedCash')}</dt>
              <dd className="font-semibold tabular-nums">{formatMoney(shift.closingCash)}</dd>
            </div>
            <div>
              <dt className="text-muted">{t('closeShift.diff')}</dt>
              <dd
                className={
                  difference === 0
                    ? 'font-semibold text-brand-dark'
                    : (difference ?? 0) > 0
                      ? 'font-semibold text-brand-dark'
                      : 'font-semibold text-danger'
                }
              >
                {difference == null
                  ? '—'
                  : difference === 0
                    ? t('closeShift.balanced')
                    : `${difference > 0 ? '+' : ''}${formatMoney(difference)}`}
              </dd>
            </div>
          </>
        )}
      </dl>
      {shift.notes && (
        <p className="mt-2 text-sm text-muted">
          {t('closeShift.notePrefix')} {shift.notes}
        </p>
      )}
    </div>
  )
}
