import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AuthContext, type AuthStatus, type AuthValue } from './auth-context'
import {
  createBusiness as createBusinessRequest,
  staffLogin,
  staffLogout,
  staffMe,
  updateOwnUiLanguage,
} from './lib/auth-api'
import type { BusinessInfo, StaffUser } from './lib/auth'
import { rememberBusinessCode } from './lib/auth'
import type { BusinessEntitlements } from './lib/entitlements'
import { storeUiLanguage, type UiLanguage } from './i18n/locales'
import { isSupabaseConfigured, setStaffSessionToken, getStaffSessionToken } from './lib/supabase'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>(() => (isSupabaseConfigured ? 'loading' : 'missing-config'))
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [staff, setStaff] = useState<StaffUser | null>(null)
  const [business, setBusiness] = useState<BusinessInfo | null>(null)
  const [entitlements, setEntitlements] = useState<BusinessEntitlements | null>(null)
  const busyRef = useRef(false)

  const refresh = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setStaff(null)
      setBusiness(null)
      setEntitlements(null)
      setStatus('missing-config')
      setError(null)
      return
    }

    setStatus((current) => (current === 'ready' ? current : 'loading'))
    setError(null)

    try {
      const token = getStaffSessionToken()
      if (token) {
        const session = await staffMe()
        if (session) {
          setStaffSessionToken(session.token)
          setStaff(session.staff)
          setBusiness(session.business)
          setEntitlements(session.entitlements)
          rememberBusinessCode(session.business.code)
          setStatus('ready')
          return
        }
        setStaffSessionToken(null)
      }

      setStaff(null)
      setBusiness(null)
      setEntitlements(null)
      setStatus('needs-login')
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No se pudo validar la sesión'
      setStaff(null)
      setBusiness(null)
      setEntitlements(null)
      setError(message)
      if (message.includes('012_businesses') || message.includes('004_staff_auth')) {
        setStatus('needs-migration')
      } else {
        setStatus('error')
      }
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const value = useMemo<AuthValue>(() => {
    const withBusy = async <T,>(action: () => Promise<T>): Promise<T> => {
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

    const applySession = (session: {
      token: string
      staff: StaffUser
      business: BusinessInfo
      entitlements: BusinessEntitlements
    }) => {
      setStaffSessionToken(session.token)
      setStaff(session.staff)
      setBusiness(session.business)
      setEntitlements(session.entitlements)
      rememberBusinessCode(session.business.code)
      setStatus('ready')
      setError(null)
    }

    const login = async (staffId: string, pin: string) => {
      const session = await withBusy(() => staffLogin(staffId, pin))
      applySession(session)
    }

    const createBusiness = async (input: {
      code: string
      name: string
      adminName: string
      pin: string
      email?: string
    }) => {
      const session = await withBusy(() => createBusinessRequest(input))
      applySession(session)
    }

    const logout = async () => {
      try {
        await withBusy(async () => {
          try {
            await staffLogout()
          } catch {
            // Igual limpiamos la sesión local.
          }
        })
      } finally {
        setStaffSessionToken(null)
        setStaff(null)
        setBusiness(null)
        setEntitlements(null)
        setError(null)
        setStatus('needs-login')
      }
    }

    const setUiLanguage = async (language: UiLanguage) => {
      const next = await withBusy(() => updateOwnUiLanguage(language))
      storeUiLanguage(next)
      setStaff((current) => (current ? { ...current, uiLanguage: next } : current))
    }

    return {
      status,
      error,
      busy,
      staff,
      business,
      entitlements,
      isAdmin: staff?.role === 'admin',
      refresh,
      login,
      createBusiness,
      logout,
      setUiLanguage,
    }
  }, [status, error, busy, staff, business, entitlements, refresh])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
