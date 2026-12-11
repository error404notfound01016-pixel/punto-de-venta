export type PlanStatus = 'trial' | 'pro' | 'expired'

export type EntitlementFeature = 'inventory' | 'audit' | 'export' | 'unlimited_staff'

export type BusinessEntitlements = {
  status: PlanStatus
  trialEndsAt: string | null
  subscriptionEndsAt: string | null
  subscriptionStatus: string | null
  staffLimit: number | null
  features: Record<EntitlementFeature, boolean>
}

export const DEFAULT_ENTITLEMENTS: BusinessEntitlements = {
  status: 'expired',
  trialEndsAt: null,
  subscriptionEndsAt: null,
  subscriptionStatus: null,
  staffLimit: null,
  features: {
    inventory: false,
    audit: false,
    export: false,
    unlimited_staff: false,
  },
}

function normalizePlanStatus(raw: unknown): PlanStatus {
  if (raw === 'trial' || raw === 'pro' || raw === 'expired') return raw
  // Compat: backends viejos devolvían 'free' como tier limitado.
  if (raw === 'free') return 'expired'
  return 'expired'
}

export function normalizeEntitlements(raw: unknown): BusinessEntitlements {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_ENTITLEMENTS, features: { ...DEFAULT_ENTITLEMENTS.features } }
  }
  const value = raw as Record<string, unknown>
  const status = normalizePlanStatus(value.status)
  const trialEndsAt =
    typeof value.trial_ends_at === 'string'
      ? value.trial_ends_at
      : typeof value.trialEndsAt === 'string'
        ? value.trialEndsAt
        : null
  const subscriptionEndsAt =
    typeof value.subscription_ends_at === 'string'
      ? value.subscription_ends_at
      : typeof value.subscriptionEndsAt === 'string'
        ? value.subscriptionEndsAt
        : null
  const subscriptionStatus =
    typeof value.subscription_status === 'string'
      ? value.subscription_status
      : typeof value.subscriptionStatus === 'string'
        ? value.subscriptionStatus
        : null
  const staffLimitRaw =
    typeof value.staff_limit === 'number' && Number.isFinite(value.staff_limit)
      ? Math.trunc(value.staff_limit)
      : typeof value.staffLimit === 'number' && Number.isFinite(value.staffLimit)
        ? Math.trunc(value.staffLimit)
        : null

  const featuresRaw =
    value.features && typeof value.features === 'object' && !Array.isArray(value.features)
      ? (value.features as Record<string, unknown>)
      : {}

  const pro = status === 'pro' || status === 'trial'
  const feature = (key: EntitlementFeature): boolean => {
    if (typeof featuresRaw[key] === 'boolean') return featuresRaw[key] as boolean
    return pro
  }

  return {
    status,
    trialEndsAt,
    subscriptionEndsAt,
    subscriptionStatus,
    staffLimit: pro ? null : staffLimitRaw,
    features: {
      inventory: feature('inventory'),
      audit: feature('audit'),
      export: feature('export'),
      unlimited_staff: feature('unlimited_staff'),
    },
  }
}

export function planStatusLabel(status: PlanStatus, lang: 'es' | 'en' = 'es'): string {
  if (lang === 'en') {
    if (status === 'trial') return 'Pro trial'
    if (status === 'pro') return 'Pro'
    return 'Expired'
  }
  if (status === 'trial') return 'Prueba Pro'
  if (status === 'pro') return 'Pro'
  return 'Vencido'
}

/** Días de calendario hasta la fecha (0 = hoy, 1 = mañana). */
export function calendarDaysUntil(iso: string | null, now = new Date()): number | null {
  if (!iso) return null
  // Usar YYYY-MM-DD del string para no correr el día por UTC → hora local.
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim())
  let endDay: Date
  if (match) {
    endDay = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  } else {
    const end = new Date(iso)
    if (!Number.isFinite(end.getTime())) return null
    endDay = new Date(end.getFullYear(), end.getMonth(), end.getDate())
  }
  if (!Number.isFinite(endDay.getTime())) return null
  const startDay = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((endDay.getTime() - startDay.getTime()) / (1000 * 60 * 60 * 24))
}

export function trialDaysLeft(trialEndsAt: string | null, now = new Date()): number | null {
  const days = calendarDaysUntil(trialEndsAt, now)
  if (days == null) return null
  return Math.max(0, days)
}

export const SUBSCRIPTION_EXPIRED_SELL_MESSAGE =
  'Tu prueba o suscripción Pro venció. Suscribite para seguir cobrando.'

export const SUBSCRIPTION_EXPIRED_SELL_MESSAGE_EN =
  'Your Pro trial or subscription expired. Subscribe to keep charging.'

/** Acceso operativo cortado: trial terminado o Pro vencido. */
export function isSubscriptionExpired(
  status: PlanStatus,
  subscriptionEndsAt: string | null,
  now = new Date(),
): boolean {
  if (status === 'expired') return true
  if (status !== 'pro') return false
  const days = calendarDaysUntil(subscriptionEndsAt, now)
  return days != null && days < 0
}

export function subscriptionReminderMessage(daysLeft: number, kind: 'trial' | 'subscription' = 'subscription'): string {
  if (kind === 'trial') {
    if (daysLeft < 0) return 'Tu prueba Pro ya terminó.'
    if (daysLeft === 0) return 'Hoy termina tu prueba Pro.'
    if (daysLeft === 1) return 'Mañana termina tu prueba Pro.'
    return `En ${daysLeft} días termina tu prueba Pro.`
  }
  if (daysLeft < 0) return 'Tu suscripción Pro ya venció.'
  if (daysLeft === 0) return 'Hoy vence tu suscripción Pro.'
  if (daysLeft === 1) return 'Mañana vence tu suscripción Pro.'
  return `En ${daysLeft} días vence tu suscripción Pro.`
}

export function subscriptionEndsSummary(
  subscriptionEndsAt: string | null,
  formatDate: (iso: string) => string,
  t?: (key: string, params?: Record<string, string | number>) => string,
): string | null {
  if (!subscriptionEndsAt) return null
  const days = calendarDaysUntil(subscriptionEndsAt)
  const dateLabel = formatDate(subscriptionEndsAt)
  if (t) {
    if (days == null) return t('entitlements.endsAt', { date: dateLabel })
    if (days < 0) return t('entitlements.endedAt', { date: dateLabel })
    if (days === 0) return t('entitlements.endsToday', { date: dateLabel })
    if (days === 1) return t('entitlements.endsTomorrow', { date: dateLabel })
    return t('entitlements.endsIn', { date: dateLabel, days })
  }
  if (days == null) return `Vence el ${dateLabel}`
  if (days < 0) return `Venció el ${dateLabel}`
  if (days === 0) return `Vence hoy (${dateLabel})`
  if (days === 1) return `Vence mañana (${dateLabel})`
  return `Vence el ${dateLabel} · ${days} días`
}

export function proUpgradeMessage(feature?: EntitlementFeature): string {
  switch (feature) {
    case 'inventory':
      return 'El inventario físico es del plan Pro.'
    case 'audit':
      return 'La auditoría es del plan Pro.'
    case 'export':
      return 'Los exportes son del plan Pro.'
    case 'unlimited_staff':
      return 'Suscribite a Pro para seguir administrando el equipo con acceso completo.'
    default:
      return 'Esa función es del plan Pro. Suscribite para continuar.'
  }
}
