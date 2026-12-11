import { cn } from './cn'

export const btnPrimary = (extra?: string) =>
  cn(
    'inline-flex items-center justify-center rounded-xl bg-brand px-3.5 py-2.5 font-bold text-white transition-colors',
    'hover:bg-brand-dark disabled:cursor-not-allowed disabled:bg-line disabled:text-muted',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
    extra,
  )

export const btnGhost = (extra?: string) =>
  cn(
    'inline-flex items-center justify-center rounded-xl border border-line bg-white px-3.5 py-2.5 font-bold text-ink',
    'hover:border-brand disabled:cursor-not-allowed disabled:opacity-55',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
    extra,
  )

/** Ghost sobre fondos oscuros (hero/CTA). Sin text-ink para que el cream no pierda por orden CSS. */
export const btnGhostOnDark = (extra?: string) =>
  cn(
    'inline-flex items-center justify-center rounded-xl border border-white/30 bg-white/10 px-3.5 py-2.5 font-bold text-cream transition-colors',
    'hover:border-cream disabled:cursor-not-allowed disabled:opacity-55',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cream',
    extra,
  )

export const btnDanger = (extra?: string) =>
  cn(
    'inline-flex items-center justify-center rounded-xl bg-transparent px-3.5 py-2.5 font-bold text-danger',
    'hover:bg-danger-soft disabled:cursor-not-allowed disabled:opacity-55',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
    extra,
  )

export const panel = (extra?: string) =>
  cn('rounded-2xl border border-line bg-card shadow-panel', extra)

export const fieldLabel = (extra?: string) =>
  cn('flex flex-col gap-1.5 text-[13px] text-muted', extra)

export const chip = (active: boolean, extra?: string) =>
  cn(
    'rounded-full border px-3 py-1.5 text-sm transition-colors',
    active
      ? 'border-brand bg-brand-soft font-semibold text-brand-dark'
      : 'border-line bg-white text-ink hover:border-brand',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
    extra,
  )

export const fieldInput = (extra?: string) =>
  cn(
    'h-11 w-full rounded-xl border border-line bg-white px-3.5 text-ink',
    'focus:border-brand focus:outline-2 focus:outline-brand-soft',
    extra,
  )
