import { createContext, useContext } from 'react'
import type { PosSettings } from './lib/settings'

export type SettingsStatus = 'loading' | 'ready' | 'error' | 'missing-config'

export type SettingsValue = {
  status: SettingsStatus
  error: string | null
  busy: boolean
  settings: PosSettings
  brandInitial: string
  refresh: () => Promise<void>
  updateSettings: (next: PosSettings) => Promise<PosSettings>
  resetSettings: () => Promise<PosSettings>
}

export const SettingsContext = createContext<SettingsValue | null>(null)

export function useSettings() {
  const value = useContext(SettingsContext)
  if (!value) throw new Error('useSettings tiene que usarse dentro de SettingsProvider')
  return value
}
