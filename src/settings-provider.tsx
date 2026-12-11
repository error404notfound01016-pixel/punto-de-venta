import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useAuth } from './auth-context'
import { fetchSettings, savePosSettings } from './lib/api'
import { brandMark, DEFAULT_SETTINGS, normalizeSettings, type PosSettings } from './lib/settings'
import { isSupabaseConfigured } from './lib/supabase'
import { applyTheme } from './lib/theme'
import { setActiveTimeZone } from './lib/timezone'
import { SettingsContext, type SettingsStatus, type SettingsValue } from './settings-context'

export function SettingsProvider({ children }: { children: ReactNode }) {
  const { business } = useAuth()
  const businessId = business?.id ?? null
  const [status, setStatus] = useState<SettingsStatus>(() => (isSupabaseConfigured ? 'loading' : 'missing-config'))
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [settings, setSettings] = useState<PosSettings>(() => normalizeSettings(DEFAULT_SETTINGS))
  const busyRef = useRef(false)

  useEffect(() => {
    applyTheme(settings.theme)
  }, [settings.theme])

  useEffect(() => {
    setActiveTimeZone(settings.timezone)
  }, [settings.timezone])

  const refresh = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setStatus('missing-config')
      setError(null)
      return
    }
    if (!businessId) {
      setStatus('loading')
      setError(null)
      return
    }

    setStatus((current) => (current === 'ready' ? current : 'loading'))
    setError(null)
    try {
      const next = await fetchSettings(businessId)
      setSettings(next)
      setStatus('ready')
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No se pudo cargar la configuración'
      setError(message)
      setStatus('error')
    }
  }, [businessId])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const value = useMemo<SettingsValue>(() => {
    const withBusy = async (action: () => Promise<PosSettings>) => {
      if (busyRef.current) throw new Error('Hay otra operación en curso')
      busyRef.current = true
      setBusy(true)
      try {
        return await action()
      } finally {
        busyRef.current = false
        setBusy(false)
      }
    }

    const updateSettings = async (next: PosSettings) => {
      if (!businessId) throw new Error('Tenés que iniciar sesión')
      const saved = await withBusy(() => savePosSettings(businessId, next))
      setSettings(saved)
      setStatus('ready')
      setError(null)
      return saved
    }

    const resetSettings = async () => {
      if (!businessId) throw new Error('Tenés que iniciar sesión')
      const saved = await withBusy(() => savePosSettings(businessId, DEFAULT_SETTINGS))
      setSettings(saved)
      setStatus('ready')
      setError(null)
      return saved
    }

    return {
      status,
      error,
      busy,
      settings,
      brandInitial: brandMark(settings.businessName),
      refresh,
      updateSettings,
      resetSettings,
    }
  }, [status, error, busy, settings, refresh, businessId])

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>
}
