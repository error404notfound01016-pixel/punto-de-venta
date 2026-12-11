import type { UiLanguage } from '../i18n/locales'
import type { BusinessEntitlements } from './entitlements'

export type StaffRole = 'admin' | 'cajero'

export type StaffUser = {
  id: string
  name: string
  role: StaffRole
  uiLanguage: UiLanguage
}

export type StaffAdminRow = StaffUser & {
  active: boolean
  createdAt: string
}

export type BusinessInfo = {
  id: string
  code: string
  name: string
}

export type AuthSession = {
  token: string
  expiresAt: string
  staff: StaffUser
  business: BusinessInfo
  entitlements: BusinessEntitlements
}

export const BUSINESS_CODE_STORAGE_KEY = 'ventas.businessCode'

export function isStaffRole(value: unknown): value is StaffRole {
  return value === 'admin' || value === 'cajero'
}

export function roleLabel(role: StaffRole, lang: UiLanguage = 'es'): string {
  if (lang === 'en') return role === 'admin' ? 'Admin' : 'Cashier'
  return role === 'admin' ? 'Administrador' : 'Cajero'
}

/** Contraseña: ASCII printable sin espacios, máx. 32. */
export function normalizePin(raw: string): string {
  return raw.replace(/\s/g, '').slice(0, 32)
}

export function isValidPin(pin: string): boolean {
  return /^[\x21-\x7E]{4,32}$/.test(pin)
}

export const PASSWORD_HINT = 'Entre 4 y 32 caracteres, sin espacios'

export function normalizeBusinessCodeInput(raw: string): string {
  return raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 16)
}

export function isValidBusinessCode(code: string): boolean {
  return /^[A-Z0-9]{3,16}$/.test(code)
}

export function normalizeEmailInput(raw: string): string {
  return raw.trim().toLowerCase().slice(0, 160)
}

export function isValidEmail(email: string): boolean {
  return /^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/i.test(email)
}

export function loadRememberedBusinessCode(): string {
  try {
    const raw = localStorage.getItem(BUSINESS_CODE_STORAGE_KEY)
    if (!raw) return ''
    return normalizeBusinessCodeInput(raw)
  } catch {
    return ''
  }
}

export function rememberBusinessCode(code: string): void {
  try {
    const normalized = normalizeBusinessCodeInput(code)
    if (normalized) localStorage.setItem(BUSINESS_CODE_STORAGE_KEY, normalized)
    else localStorage.removeItem(BUSINESS_CODE_STORAGE_KEY)
  } catch {
    // ignore
  }
}
