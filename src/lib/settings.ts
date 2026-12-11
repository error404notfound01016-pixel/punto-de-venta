import { PAYMENT_METHODS, type PaymentMethod } from '../types'
import { DEFAULT_BUSINESS_NAME, DEFAULT_BUSINESS_TAGLINE } from './brand'
import { DEFAULT_THEME, normalizeTheme, type ThemeColors } from './theme'
import { DEFAULT_TIMEZONE, normalizeTimeZone } from './timezone'

export type CashierPermissions = {
  caja: boolean
  ventas: boolean
  anularVentas: boolean
  turnos: boolean
  reportes: boolean
  productosVer: boolean
  productosEditar: boolean
  stock: boolean
  inventario: boolean
  config: boolean
}

export const DEFAULT_CASHIER_PERMISSIONS: CashierPermissions = {
  caja: true,
  ventas: true,
  anularVentas: false,
  turnos: true,
  reportes: true,
  productosVer: false,
  productosEditar: false,
  stock: false,
  inventario: false,
  config: false,
}

export const CASHIER_PERMISSION_FIELDS: {
  key: keyof CashierPermissions
  label: string
  description: string
}[] = [
  { key: 'caja', label: 'Caja', description: 'Cobrar y usar el mostrador' },
  { key: 'ventas', label: 'Ventas', description: 'Ver el historial de tickets' },
  { key: 'anularVentas', label: 'Anular ventas', description: 'Anular tickets ya cobrados' },
  { key: 'turnos', label: 'Turnos', description: 'Abrir, cerrar y ver turnos de caja' },
  { key: 'reportes', label: 'Reportes', description: 'Ver reportes y el resumen de hoy' },
  { key: 'productosVer', label: 'Ver productos', description: 'Consultar el catálogo' },
  { key: 'productosEditar', label: 'Editar productos', description: 'Alta, edición y baja del catálogo' },
  { key: 'stock', label: 'Ajustes de stock', description: 'Entradas y mermas con historial' },
  { key: 'inventario', label: 'Inventario', description: 'Conteo y aplicación de inventario' },
  { key: 'config', label: 'Configuración', description: 'Entrar a ajustes generales (sin usuarios ni permisos)' },
]

export type PosSettings = {
  businessName: string
  tagline: string
  /** IANA timezone del negocio, p. ej. America/Argentina/Buenos_Aires */
  timezone: string
  lowStockThreshold: number
  receiptFooter: string
  enabledPayments: PaymentMethod[]
  showScanHints: boolean
  /** Duración del toast al agregar/escanear (ms). */
  scanToastMs: number
  defaultCategory: string
  suggestedCategories: string[]
  defaultStock: number
  showRestoreExamples: boolean
  cashShiftsEnabled: boolean
  kioskModeEnabled: boolean
  autoPrintReceipt: boolean
  discountsEnabled: boolean
  maxDiscountPercent: number
  requirePinAbovePercent: number
  cashierPermissions: CashierPermissions
  theme: ThemeColors
}

/** Valor por defecto persistido (español). En UI usar `localizeReceiptFooter`. */
export const DEFAULT_RECEIPT_FOOTER = 'Comprobante interno, no fiscal'

export const DEFAULT_SETTINGS: PosSettings = {
  businessName: DEFAULT_BUSINESS_NAME,
  tagline: DEFAULT_BUSINESS_TAGLINE,
  timezone: DEFAULT_TIMEZONE,
  lowStockThreshold: 5,
  receiptFooter: DEFAULT_RECEIPT_FOOTER,
  enabledPayments: PAYMENT_METHODS.map((method) => method.id),
  showScanHints: false,
  scanToastMs: 2500,
  defaultCategory: 'General',
  suggestedCategories: ['Bebidas', 'Golosinas', 'Snacks', 'Almacén', 'General'],
  defaultStock: 1,
  showRestoreExamples: true,
  cashShiftsEnabled: false,
  kioskModeEnabled: false,
  autoPrintReceipt: false,
  discountsEnabled: false,
  maxDiscountPercent: 50,
  requirePinAbovePercent: 10,
  cashierPermissions: { ...DEFAULT_CASHIER_PERMISSIONS },
  theme: { ...DEFAULT_THEME },
}

export const SCAN_TOAST_MS_MIN = 500
export const SCAN_TOAST_MS_MAX = 15000

/** Si el pie es el default de DB (o vacío), muestra la traducción del idioma actual. */
export function localizeReceiptFooter(
  value: string | null | undefined,
  t: (key: string, params?: Record<string, string | number>) => string,
): string {
  const trimmed = (value ?? '').trim()
  if (!trimmed || trimmed === DEFAULT_RECEIPT_FOOTER) return t('receipt.defaultFooter')
  return trimmed
}

export function normalizeScanToastMs(raw: unknown): number {
  const value =
    typeof raw === 'number'
      ? raw
      : typeof raw === 'string' && raw.trim() !== ''
        ? Number(raw)
        : DEFAULT_SETTINGS.scanToastMs
  if (!Number.isFinite(value)) return DEFAULT_SETTINGS.scanToastMs
  return Math.min(SCAN_TOAST_MS_MAX, Math.max(SCAN_TOAST_MS_MIN, Math.round(value)))
}

export function normalizeCashierPermissions(raw: unknown): CashierPermissions {
  const source =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Partial<Record<keyof CashierPermissions, unknown>>)
      : {}
  const next: CashierPermissions = { ...DEFAULT_CASHIER_PERMISSIONS }
  for (const key of Object.keys(DEFAULT_CASHIER_PERMISSIONS) as (keyof CashierPermissions)[]) {
    if (typeof source[key] === 'boolean') next[key] = source[key] as boolean
  }
  if (next.productosEditar) next.productosVer = true
  if (next.anularVentas) next.ventas = true
  return next
}

const LEGACY_LOCAL_KEY = 'ventas.settings'
const CATEGORY_MAX = 40

function isPaymentMethod(value: unknown): value is PaymentMethod {
  return typeof value === 'string' && PAYMENT_METHODS.some((method) => method.id === value)
}

export function normalizeCategoryName(value: string): string {
  return value.trim().replace(/\s+/g, ' ').slice(0, CATEGORY_MAX)
}

function normalizeCategoryList(raw: unknown, fallback: string[]): string[] {
  if (!Array.isArray(raw)) return [...fallback]
  const seen = new Set<string>()
  const list: string[] = []
  for (const item of raw) {
    if (typeof item !== 'string') continue
    const name = normalizeCategoryName(item)
    if (!name) continue
    const key = name.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    list.push(name)
    if (list.length >= 40) break
  }
  return list.length > 0 ? list : [...fallback]
}

export function normalizeSettings(raw: unknown): PosSettings {
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_SETTINGS,
      enabledPayments: [...DEFAULT_SETTINGS.enabledPayments],
      suggestedCategories: [...DEFAULT_SETTINGS.suggestedCategories],
      cashierPermissions: { ...DEFAULT_SETTINGS.cashierPermissions },
      theme: { ...DEFAULT_SETTINGS.theme },
    }
  }

  const value = raw as Partial<PosSettings>
  const businessName =
    typeof value.businessName === 'string' && value.businessName.trim()
      ? value.businessName.trim().slice(0, 60)
      : DEFAULT_SETTINGS.businessName
  const tagline =
    typeof value.tagline === 'string' ? value.tagline.trim().slice(0, 80) : DEFAULT_SETTINGS.tagline
  const timezone = normalizeTimeZone(
    (value as { timezone?: unknown }).timezone ?? DEFAULT_SETTINGS.timezone,
  )
  const lowStockThreshold =
    typeof value.lowStockThreshold === 'number' &&
    Number.isInteger(value.lowStockThreshold) &&
    value.lowStockThreshold >= 0 &&
    value.lowStockThreshold <= 999
      ? value.lowStockThreshold
      : DEFAULT_SETTINGS.lowStockThreshold
  const receiptFooter =
    typeof value.receiptFooter === 'string'
      ? value.receiptFooter.trim().slice(0, 120)
      : DEFAULT_SETTINGS.receiptFooter
  const enabledPayments = Array.isArray(value.enabledPayments)
    ? value.enabledPayments.filter(isPaymentMethod)
    : [...DEFAULT_SETTINGS.enabledPayments]
  const showScanHints =
    typeof value.showScanHints === 'boolean' ? value.showScanHints : DEFAULT_SETTINGS.showScanHints
  const scanToastMs = normalizeScanToastMs(value.scanToastMs)
  const suggestedCategories = normalizeCategoryList(
    value.suggestedCategories,
    DEFAULT_SETTINGS.suggestedCategories,
  )
  const defaultCategoryRaw =
    typeof value.defaultCategory === 'string'
      ? normalizeCategoryName(value.defaultCategory)
      : DEFAULT_SETTINGS.defaultCategory
  const defaultCategory =
    defaultCategoryRaw ||
    suggestedCategories[0] ||
    DEFAULT_SETTINGS.defaultCategory
  if (!suggestedCategories.some((item) => item.toLowerCase() === defaultCategory.toLowerCase())) {
    suggestedCategories.unshift(defaultCategory)
  }
  const defaultStock =
    typeof value.defaultStock === 'number' &&
    Number.isInteger(value.defaultStock) &&
    value.defaultStock >= 0 &&
    value.defaultStock <= 9999
      ? value.defaultStock
      : DEFAULT_SETTINGS.defaultStock
  const showRestoreExamples =
    typeof value.showRestoreExamples === 'boolean'
      ? value.showRestoreExamples
      : DEFAULT_SETTINGS.showRestoreExamples
  const cashShiftsEnabled =
    typeof value.cashShiftsEnabled === 'boolean'
      ? value.cashShiftsEnabled
      : DEFAULT_SETTINGS.cashShiftsEnabled
  const kioskModeEnabled =
    typeof value.kioskModeEnabled === 'boolean'
      ? value.kioskModeEnabled
      : DEFAULT_SETTINGS.kioskModeEnabled
  const autoPrintReceipt =
    typeof value.autoPrintReceipt === 'boolean'
      ? value.autoPrintReceipt
      : DEFAULT_SETTINGS.autoPrintReceipt
  const discountsEnabled =
    typeof value.discountsEnabled === 'boolean'
      ? value.discountsEnabled
      : DEFAULT_SETTINGS.discountsEnabled
  const maxDiscountPercent =
    typeof value.maxDiscountPercent === 'number' &&
    Number.isFinite(value.maxDiscountPercent) &&
    value.maxDiscountPercent >= 0 &&
    value.maxDiscountPercent <= 100
      ? Math.round(value.maxDiscountPercent * 100) / 100
      : DEFAULT_SETTINGS.maxDiscountPercent
  const requirePinAbovePercentRaw =
    typeof value.requirePinAbovePercent === 'number' &&
    Number.isFinite(value.requirePinAbovePercent) &&
    value.requirePinAbovePercent >= 0 &&
    value.requirePinAbovePercent <= 100
      ? Math.round(value.requirePinAbovePercent * 100) / 100
      : DEFAULT_SETTINGS.requirePinAbovePercent
  const requirePinAbovePercent = Math.min(requirePinAbovePercentRaw, maxDiscountPercent)
  const cashierPermissions = normalizeCashierPermissions(
    (value as { cashierPermissions?: unknown }).cashierPermissions,
  )
  const theme = normalizeTheme(value.theme)

  return {
    businessName,
    tagline: tagline || DEFAULT_SETTINGS.tagline,
    timezone,
    lowStockThreshold,
    receiptFooter: receiptFooter || DEFAULT_SETTINGS.receiptFooter,
    enabledPayments: enabledPayments.length > 0 ? enabledPayments : [...DEFAULT_SETTINGS.enabledPayments],
    showScanHints,
    scanToastMs,
    defaultCategory,
    suggestedCategories,
    defaultStock,
    showRestoreExamples,
    cashShiftsEnabled,
    kioskModeEnabled,
    autoPrintReceipt,
    discountsEnabled,
    maxDiscountPercent,
    requirePinAbovePercent,
    cashierPermissions,
    theme,
  }
}

/** Migra una sola vez la config vieja de localStorage hacia Supabase. */
export function consumeLegacyLocalSettings(): PosSettings | null {
  try {
    const raw = localStorage.getItem(LEGACY_LOCAL_KEY)
    if (raw == null) return null
    localStorage.removeItem(LEGACY_LOCAL_KEY)
    return normalizeSettings(JSON.parse(raw) as unknown)
  } catch {
    try {
      localStorage.removeItem(LEGACY_LOCAL_KEY)
    } catch {
      // ignore
    }
    return null
  }
}

export function brandMark(name: string): string {
  const trimmed = name.trim()
  return trimmed ? trimmed.charAt(0).toUpperCase() : 'V'
}

export function settingsToJson(settings: PosSettings) {
  const normalized = normalizeSettings(settings)
  return {
    businessName: normalized.businessName,
    tagline: normalized.tagline,
    timezone: normalized.timezone,
    lowStockThreshold: normalized.lowStockThreshold,
    receiptFooter: normalized.receiptFooter,
    enabledPayments: normalized.enabledPayments,
    showScanHints: normalized.showScanHints,
    scanToastMs: normalized.scanToastMs,
    defaultCategory: normalized.defaultCategory,
    suggestedCategories: normalized.suggestedCategories,
    defaultStock: normalized.defaultStock,
    showRestoreExamples: normalized.showRestoreExamples,
    cashShiftsEnabled: normalized.cashShiftsEnabled,
    kioskModeEnabled: normalized.kioskModeEnabled,
    autoPrintReceipt: normalized.autoPrintReceipt,
    discountsEnabled: normalized.discountsEnabled,
    maxDiscountPercent: normalized.maxDiscountPercent,
    requirePinAbovePercent: normalized.requirePinAbovePercent,
    cashierPermissions: { ...normalized.cashierPermissions },
    theme: { ...normalized.theme },
  }
}

/** Une categorías del catálogo con las sugeridas de la config. */
export function mergeProductCategories(existing: string[], suggested: string[]): string[] {
  const seen = new Set<string>()
  const list: string[] = []
  for (const item of [...suggested, ...existing]) {
    const name = normalizeCategoryName(item)
    if (!name) continue
    const key = name.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    list.push(name)
  }
  return list.sort((a, b) => a.localeCompare(b, 'es'))
}
