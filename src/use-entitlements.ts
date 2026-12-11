import { useAuth } from './auth-context'
import { useI18n } from './i18n-context'
import {
  calendarDaysUntil,
  DEFAULT_ENTITLEMENTS,
  isSubscriptionExpired,
  planStatusLabel,
  SUBSCRIPTION_EXPIRED_SELL_MESSAGE,
  SUBSCRIPTION_EXPIRED_SELL_MESSAGE_EN,
  trialDaysLeft,
  type EntitlementFeature,
} from './lib/entitlements'

export function useEntitlements() {
  const { entitlements } = useAuth()
  const { lang, t } = useI18n()
  const value = entitlements ?? DEFAULT_ENTITLEMENTS
  const status = value.status
  const isPro = status === 'pro'
  const isTrial = status === 'trial'
  const isExpired = status === 'expired' || isSubscriptionExpired(status, value.subscriptionEndsAt)
  const hasProAccess = isPro || isTrial
  const subscriptionDaysLeft = calendarDaysUntil(value.subscriptionEndsAt)
  const subscriptionExpired = isExpired

  return {
    entitlements: value,
    status,
    statusLabel: planStatusLabel(status, lang),
    isPro,
    isTrial,
    isExpired,
    hasProAccess,
    staffLimit: value.staffLimit,
    trialEndsAt: value.trialEndsAt,
    trialDaysLeft: trialDaysLeft(value.trialEndsAt),
    subscriptionEndsAt: value.subscriptionEndsAt,
    subscriptionStatus: value.subscriptionStatus,
    subscriptionDaysLeft,
    subscriptionExpired,
    sellBlockedMessage: subscriptionExpired
      ? lang === 'en'
        ? SUBSCRIPTION_EXPIRED_SELL_MESSAGE_EN
        : SUBSCRIPTION_EXPIRED_SELL_MESSAGE
      : null,
    can: (feature: EntitlementFeature) => Boolean(value.features[feature]),
    upgradeMessage: (feature?: EntitlementFeature) => {
      switch (feature) {
        case 'inventory':
          return t('entitlements.inventory')
        case 'audit':
          return t('entitlements.audit')
        case 'export':
          return t('entitlements.export')
        case 'unlimited_staff':
          return t('entitlements.staff')
        default:
          return t('entitlements.default')
      }
    },
  }
}
