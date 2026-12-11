import { en, es, type MessageTree } from './messages'
import {
  DEFAULT_UI_LANGUAGE,
  normalizeUiLanguage,
  type UiLanguage,
} from './locales'

const catalogs: Record<UiLanguage, MessageTree> = { es, en }

function lookup(tree: MessageTree, key: string): string | null {
  const parts = key.split('.')
  let current: string | MessageTree | undefined = tree
  for (const part of parts) {
    if (!current || typeof current === 'string') return null
    current = current[part]
  }
  return typeof current === 'string' ? current : null
}

export function t(
  lang: UiLanguage,
  key: string,
  params?: Record<string, string | number>,
): string {
  const normalized = normalizeUiLanguage(lang)
  let text =
    lookup(catalogs[normalized], key) ??
    lookup(catalogs[DEFAULT_UI_LANGUAGE], key) ??
    key
  if (params) {
    for (const [name, value] of Object.entries(params)) {
      text = text.replaceAll(`{${name}}`, String(value))
    }
  }
  return text
}

export type { UiLanguage } from './locales'
export {
  DEFAULT_UI_LANGUAGE,
  UI_LANGUAGES,
  languageLabel,
  loadStoredUiLanguage,
  normalizeUiLanguage,
  storeUiLanguage,
  isUiLanguage,
} from './locales'
