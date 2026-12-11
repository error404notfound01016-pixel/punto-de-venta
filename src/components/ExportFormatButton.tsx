import { useEffect, useId, useRef, useState } from 'react'
import { useT } from '../i18n-context'
import { cn } from '../lib/cn'
import { EXPORT_FORMATS, type ExportFormat } from '../lib/export-formats'
import { btnPrimary } from '../lib/ui'

export function ExportFormatButton({
  label,
  disabled = false,
  variant = 'primary',
  onExport,
}: {
  label?: string
  disabled?: boolean
  variant?: 'primary' | 'ghost'
  onExport: (format: ExportFormat) => void
}) {
  const t = useT()
  const downloadLabel = label ?? t('common.download')
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const menuId = useId()

  useEffect(() => {
    if (!open) return
    const onPointer = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={rootRef} className="relative inline-flex">
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        className={
          variant === 'primary'
            ? btnPrimary('min-h-11 inline-flex items-center gap-1.5')
            : cn(
                'inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-line bg-white px-3.5 py-2.5 font-bold text-ink',
                'hover:border-brand disabled:cursor-not-allowed disabled:opacity-55',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
              )
        }
        onClick={() => setOpen((value) => !value)}
      >
        {downloadLabel}
        <svg viewBox="0 0 20 20" className="size-3.5 opacity-80" aria-hidden="true">
          <path fill="currentColor" d="M5.25 7.5 10 12.25 14.75 7.5" />
        </svg>
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={t('export.format')}
          className="absolute top-[calc(100%+6px)] left-0 z-30 min-w-[148px] rounded-2xl border border-line bg-card p-1.5 text-ink shadow-panel"
        >
          {EXPORT_FORMATS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              className="flex w-full rounded-xl px-3 py-2.5 text-left text-sm transition-colors hover:bg-paper"
              onClick={() => {
                setOpen(false)
                onExport(item.id)
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}