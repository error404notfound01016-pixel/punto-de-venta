import { useState } from 'react'
import { useAuth } from '../auth-context'
import { useI18n } from '../i18n-context'
import { UI_LANGUAGES, type UiLanguage } from '../i18n/locales'
import { cn } from '../lib/cn'

type LanguageSelectProps = {
  className?: string
  /** Estilo para header oscuro */
  tone?: 'default' | 'onDark'
}

export function LanguageSelect({ className, tone = 'default' }: LanguageSelectProps) {
  const auth = useAuth()
  const { lang, setLang, t } = useI18n()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const onChange = async (next: UiLanguage) => {
    if (next === lang || busy) return
    setError(null)
    setLang(next)
    if (auth.status !== 'ready') return
    setBusy(true)
    try {
      await auth.setUiLanguage(next)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.save'))
      // Revert local if server failed
      if (auth.staff?.uiLanguage) setLang(auth.staff.uiLanguage)
    } finally {
      setBusy(false)
    }
  }

  return (
    <label
      className={cn(
        'flex flex-col gap-1 text-[13px]',
        tone === 'onDark' ? 'text-cream/80' : 'text-muted',
        className,
      )}
    >
      <span className={tone === 'onDark' ? 'sr-only' : undefined}>{t('common.language')}</span>
      <select
        value={lang}
        disabled={busy || auth.busy}
        onChange={(event) => void onChange(event.target.value as UiLanguage)}
        className={cn(
          'h-9 rounded-xl border px-2.5 text-sm',
          tone === 'onDark'
            ? 'border-cream/20 bg-white/10 text-cream'
            : 'border-line bg-white text-ink',
        )}
        aria-label={t('common.language')}
      >
        {UI_LANGUAGES.map((item) => (
          <option key={item.id} value={item.id} className="text-ink">
            {lang === 'en' ? item.labelEn : item.labelEs}
          </option>
        ))}
      </select>
      {error && (
        <span className="text-xs text-danger" role="alert">
          {error}
        </span>
      )}
    </label>
  )
}
