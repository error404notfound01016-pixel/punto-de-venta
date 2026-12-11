import { createContext, useContext } from 'react'
import type { UiLanguage } from './i18n/locales'
import type { StaffUser } from './lib/auth'
import type { BusinessInfo } from './lib/auth'
import type { BusinessEntitlements } from './lib/entitlements'

export type AuthStatus =
  | 'loading'
  | 'missing-config'
  | 'needs-migration'
  | 'needs-login'
  | 'ready'
  | 'error'

export type AuthValue = {
  status: AuthStatus
  error: string | null
  busy: boolean
  staff: StaffUser | null
  business: BusinessInfo | null
  entitlements: BusinessEntitlements | null
  isAdmin: boolean
  refresh: () => Promise<void>
  login: (staffId: string, pin: string) => Promise<void>
  createBusiness: (input: {
    code: string
    name: string
    adminName: string
    pin: string
    email?: string
  }) => Promise<void>
  logout: () => Promise<void>
  setUiLanguage: (language: UiLanguage) => Promise<void>
}

export const AuthContext = createContext<AuthValue | null>(null)

export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth tiene que usarse dentro de AuthProvider')
  return value
}

export function useIsAdmin(): boolean {
  return useAuth().isAdmin
}
