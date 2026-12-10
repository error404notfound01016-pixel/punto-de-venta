import { useAuth } from './auth-context'
import {
  calendarDaysUntil,
  DEFAULT_ENTITLEMENTS,
  isSubscriptionExpired,
  planStatusLabel,
  proUpgradeMessage,
  SUBSCRIPTION_EXPIRED_SELL_MESSAGE,
  trialDaysLeft,
  type EntitlementFeature,
} from './lib/entitlements'

export function useEntitlements() {
  const { entitlements } = useAuth()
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
    statusLabel: planStatusLabel(status),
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
    sellBlockedMessage: subscriptionExpired ? SUBSCRIPTION_EXPIRED_SELL_MESSAGE : null,
    can: (feature: EntitlementFeature) => Boolean(value.features[feature]),
    upgradeMessage: proUpgradeMessage,
  }
}
