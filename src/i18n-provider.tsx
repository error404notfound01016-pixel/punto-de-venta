import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { I18nContext } from './i18n-context'
import {
  loadStoredUiLanguage,
  normalizeUiLanguage,
  storeUiLanguage,
  t as translate,
  type UiLanguage,
} from './i18n'

type I18nProviderProps = {
  children: ReactNode
  /** Preferencia del usuario logueado; si falta, usa localStorage / es. */
  sessionLanguage?: UiLanguage | null
}

export function I18nProvider({ children, sessionLanguage }: I18nProviderProps) {
  const [lang, setLangState] = useState<UiLanguage>(() =>
    normalizeUiLanguage(sessionLanguage ?? loadStoredUiLanguage()),
  )

  useEffect(() => {
    if (sessionLanguage) {
      setLangState(normalizeUiLanguage(sessionLanguage))
      storeUiLanguage(normalizeUiLanguage(sessionLanguage))
    }
  }, [sessionLanguage])

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang
    }
  }, [lang])

  const setLang = useCallback((next: UiLanguage) => {
    const normalized = normalizeUiLanguage(next)
    setLangState(normalized)
    storeUiLanguage(normalized)
  }, [])

  const value = useMemo(
    () => ({
      lang,
      setLang,
      t: (key: string, params?: Record<string, string | number>) => translate(lang, key, params),
    }),
    [lang, setLang],
  )

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}
