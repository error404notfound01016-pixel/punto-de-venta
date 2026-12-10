import { roundMoney } from './format'

export type DiscountMode = 'percent' | 'amount'

export type TicketDiscount = {
  mode: DiscountMode
  rawValue: number
  discountAmount: number
  discountPercent: number
  payable: number
}

export function computeTicketDiscount(
  subtotal: number,
  mode: DiscountMode,
  raw: number,
): TicketDiscount {
  const safeSubtotal = roundMoney(Math.max(0, subtotal))
  const value = Number.isFinite(raw) ? Math.max(0, raw) : 0

  if (value <= 0 || safeSubtotal <= 0) {
    return {
      mode,
      rawValue: 0,
      discountAmount: 0,
      discountPercent: 0,
      payable: safeSubtotal,
    }
  }

  if (mode === 'percent') {
    const percent = Math.min(100, value)
    const discountAmount = roundMoney((safeSubtotal * percent) / 100)
    return {
      mode,
      rawValue: percent,
      discountAmount,
      discountPercent: roundMoney(percent),
      payable: roundMoney(safeSubtotal - discountAmount),
    }
  }

  const discountAmount = roundMoney(Math.min(safeSubtotal, value))
  const discountPercent =
    safeSubtotal > 0 ? roundMoney((discountAmount / safeSubtotal) * 100) : 0
  return {
    mode,
    rawValue: discountAmount,
    discountAmount,
    discountPercent,
    payable: roundMoney(safeSubtotal - discountAmount),
  }
}

export function discountNeedsAdminPin(
  discountPercent: number,
  requirePinAbovePercent: number,
  isAdmin: boolean,
): boolean {
  if (isAdmin) return false
  if (discountPercent <= 0) return false
  return discountPercent > requirePinAbovePercent
}
