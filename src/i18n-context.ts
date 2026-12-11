import { createContext, useContext } from 'react'
import type { UiLanguage } from './i18n'

export type I18nValue = {
  lang: UiLanguage
  setLang: (lang: UiLanguage) => void
  t: (key: string, params?: Record<string, string | number>) => string
}

export const I18nContext = createContext<I18nValue | null>(null)

export function useI18n(): I18nValue {
  const value = useContext(I18nContext)
  if (!value) throw new Error('useI18n must be used within I18nProvider')
  return value
}

export function useT() {
  return useI18n().t
}
