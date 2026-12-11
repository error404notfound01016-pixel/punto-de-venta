export type UiLanguage = 'es' | 'en'

export const UI_LANGUAGES: { id: UiLanguage; labelEs: string; labelEn: string }[] = [
  { id: 'es', labelEs: 'Español', labelEn: 'Spanish' },
  { id: 'en', labelEs: 'Inglés', labelEn: 'English' },
]

export const DEFAULT_UI_LANGUAGE: UiLanguage = 'es'
export const UI_LANGUAGE_STORAGE_KEY = 'niva.uiLanguage'

export function isUiLanguage(value: unknown): value is UiLanguage {
  return value === 'es' || value === 'en'
}

export function normalizeUiLanguage(value: unknown): UiLanguage {
  return isUiLanguage(value) ? value : DEFAULT_UI_LANGUAGE
}

export function loadStoredUiLanguage(): UiLanguage {
  if (typeof window === 'undefined') return DEFAULT_UI_LANGUAGE
  try {
    return normalizeUiLanguage(window.localStorage.getItem(UI_LANGUAGE_STORAGE_KEY))
  } catch {
    return DEFAULT_UI_LANGUAGE
  }
}

export function storeUiLanguage(lang: UiLanguage) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(UI_LANGUAGE_STORAGE_KEY, lang)
  } catch {
    // ignore
  }
}

export function languageLabel(lang: UiLanguage, inLang: UiLanguage = lang): string {
  const row = UI_LANGUAGES.find((item) => item.id === lang)
  if (!row) return lang
  return inLang === 'en' ? row.labelEn : row.labelEs
}
