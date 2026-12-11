import { useEffect } from 'react'
import { useT } from '../i18n-context'
import { cn } from '../lib/cn'

export type ScanToastNotice = {
  tone: 'ok' | 'error'
  text: string
  barcode?: string
}

type ScanToastProps = {
  notice: ScanToastNotice
  durationMs: number
  onClose: () => void
  onLoadProduct?: (barcode: string) => void
}

export function ScanToast({ notice, durationMs, onClose, onLoadProduct }: ScanToastProps) {
  const t = useT()
  const sticky = Boolean(notice.barcode)

  useEffect(() => {
    if (sticky) return
    const timeout = window.setTimeout(onClose, durationMs)
    return () => window.clearTimeout(timeout)
  }, [durationMs, notice.barcode, notice.text, notice.tone, onClose, sticky])

  return (
    <div
      className={cn(
        'pointer-events-auto fixed bottom-4 left-4 z-50 w-[min(22rem,calc(100vw-2rem))] animate-[toast-in_180ms_ease-out]',
        'max-md:bottom-24',
      )}
      role="status"
      aria-live="polite"
    >
      <div
        className={cn(
          'flex items-start gap-3 rounded-2xl border px-3.5 py-3 shadow-panel',
          notice.tone === 'ok'
            ? 'border-brand/25 bg-card text-brand-dark'
            : 'border-danger/25 bg-card text-danger',
        )}
      >
        <span
          className={cn(
            'mt-0.5 size-2.5 shrink-0 rounded-full',
            notice.tone === 'ok' ? 'bg-brand' : 'bg-danger',
          )}
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold leading-snug">{notice.text}</p>
          {notice.barcode && onLoadProduct && (
            <button
              type="button"
              data-kiosk-allow-focus
              className="mt-2 rounded-lg bg-danger-soft px-2.5 py-1.5 text-xs font-semibold text-danger"
              onClick={() => onLoadProduct(notice.barcode!)}
            >
              {t('pos.loadThisProduct')}
            </button>
          )}
        </div>
        <button
          type="button"
          data-kiosk-allow-focus
          className="shrink-0 rounded-lg px-1.5 py-0.5 text-lg leading-none text-muted hover:bg-paper"
          aria-label={t('pos.closeToast')}
          onClick={onClose}
        >
          ×
        </button>
      </div>
    </div>
  )
}
