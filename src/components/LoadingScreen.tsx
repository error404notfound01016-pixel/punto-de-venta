import { useT } from '../i18n-context'
import { APP_NAME } from '../lib/brand'
import { cn } from '../lib/cn'

type LoadingScreenProps = {
  label?: string
  className?: string
}

export function LoadingScreen({ label, className }: LoadingScreenProps) {
  const t = useT()
  const text = label ?? t('common.loading')

  return (
    <div className={cn('grid min-h-dvh place-items-center bg-paper p-6', className)} role="status" aria-live="polite">
      <div className="flex flex-col items-center gap-4">
        <p className="font-display text-2xl font-bold tracking-tight text-brand">{APP_NAME}</p>
        <span
          className="size-10 animate-spin rounded-full border-[3px] border-brand/20 border-t-brand"
          aria-hidden="true"
        />
        <p className="text-sm font-medium tracking-wide text-muted">{text}</p>
      </div>
    </div>
  )
}
