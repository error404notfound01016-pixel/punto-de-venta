import { useEffect, useId, useRef, useState } from 'react'
import { useT } from '../i18n-context'
import { cn } from '../lib/cn'

export type ReportsScreen = 'hoy' | 'graficos' | 'reportes' | 'auditoria'

type ReportsMenuProps = {
  active: boolean
  current: ReportsScreen | null
  showAudit?: boolean
  onSelect: (screen: ReportsScreen) => void
}

export function ReportsMenu({ active, current, showAudit = false, onSelect }: ReportsMenuProps) {
  const t = useT()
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
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        aria-current={active ? 'page' : undefined}
        onClick={() => setOpen((value) => !value)}
        className={cn(
          'inline-flex items-center gap-1 rounded-full px-3.5 py-2 text-sm transition-colors',
          active ? 'bg-cream font-semibold text-ink' : 'text-cream/80 hover:bg-white/5',
        )}
      >
        {t('nav.reportes')}
        <svg viewBox="0 0 20 20" className="size-3.5 opacity-80" aria-hidden="true">
          <path
            fill="currentColor"
            d="M5.25 7.5 10 12.25 14.75 7.5"
          />
        </svg>
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={t('nav.reportes')}
          className="absolute top-[calc(100%+6px)] left-0 z-30 min-w-[220px] rounded-2xl border border-line bg-card p-1.5 text-ink shadow-panel"
        >
          <MenuItem
            active={current === 'hoy'}
            onClick={() => {
              onSelect('hoy')
              setOpen(false)
            }}
          >
            {t('nav.resumen')}
          </MenuItem>
          <MenuItem
            active={current === 'graficos'}
            onClick={() => {
              onSelect('graficos')
              setOpen(false)
            }}
          >
            {t('nav.charts')}
          </MenuItem>
          <MenuItem
            active={current === 'reportes'}
            onClick={() => {
              onSelect('reportes')
              setOpen(false)
            }}
          >
            {t('nav.exportar')}
          </MenuItem>
          {showAudit && (
            <MenuItem
              active={current === 'auditoria'}
              onClick={() => {
                onSelect('auditoria')
                setOpen(false)
              }}
            >
              {t('nav.auditoria')}
            </MenuItem>
          )}
        </div>
      )}
    </div>
  )
}

function MenuItem({
  children,
  active,
  onClick,
}: {
  children: string
  active?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={cn(
        'flex w-full rounded-xl px-3 py-2.5 text-left text-sm transition-colors',
        active ? 'bg-brand-soft font-semibold text-brand-dark' : 'hover:bg-paper',
      )}
    >
      {children}
    </button>
  )
}
