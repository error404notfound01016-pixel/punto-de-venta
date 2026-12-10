import { BRAND_FAMILY } from '../lib/brand'
import { cn } from '../lib/cn'

type PoweredByNivaProps = {
  className?: string
  /** `bar` = pie del layout. `fixed` = pantallas de login. */
  variant?: 'bar' | 'fixed'
}

export function PoweredByNiva({ className, variant = 'fixed' }: PoweredByNivaProps) {
  return (
    <p
      className={cn(
        'no-print select-none text-[11px] tracking-wide text-muted/65',
        variant === 'fixed' && 'pointer-events-none fixed bottom-1 left-3 z-10',
        variant === 'bar' && 'px-4 py-1.5',
        className,
      )}
      aria-hidden="true"
    >
      Powered by{' '}
      <span className="font-display font-semibold text-brand/75">
        {BRAND_FAMILY}
        <sup className="ml-px text-[0.7em] leading-none">®</sup>
      </span>
    </p>
  )
}
