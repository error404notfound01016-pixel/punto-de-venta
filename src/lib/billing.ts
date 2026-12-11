import { requireSupabase, getStaffSessionToken } from './supabase'

export const PRO_MONTHLY_PRICE_ARS = Number(
  import.meta.env.VITE_BILLING_PRO_PRICE?.trim() || '9990',
)

/** Solo el monto, p. ej. `$9.990`. */
export function formatProPriceAmount(amount = PRO_MONTHLY_PRICE_ARS): string {
  if (!Number.isFinite(amount)) return '$9.990'
  return `$${amount.toLocaleString('es-AR')}`
}

/** Monto + “/ mes|month” según `t('billing.priceMonth')`. */
export function formatProPriceLabel(
  t?: (key: string, params?: Record<string, string | number>) => string,
  amount = PRO_MONTHLY_PRICE_ARS,
): string {
  const price = formatProPriceAmount(amount)
  if (t) return t('billing.priceMonth', { price })
  return `${price} / mes`
}

export type BillingStatus = {
  plan: string | null
  subscriptionStatus: string | null
  subscriptionEndsAt: string | null
  mpPreapprovalId: string | null
  latest: {
    id: string
    status: string
    mpPreapprovalId: string | null
    payerEmail: string | null
    currentPeriodEndsAt: string | null
    lastPaymentAt: string | null
    checkoutUrl: string | null
    updatedAt: string
  } | null
}

export type CreateCheckoutResult =
  | { ok: true; alreadyActive: true; subscriptionEndsAt: string | null; message: string }
  | { ok: true; alreadyActive: false; checkoutUrl: string; mpPreapprovalId: string }
  | { ok: false; error: string }

function friendlyBillingError(message: string, fallback: string): string {
  const lower = message.toLowerCase()
  if (lower.includes('email')) return message
  if (lower.includes('administrador')) return message
  if (lower.includes('mp_access_token') || lower.includes('mercado pago')) return message
  if (lower.includes('404') || lower.includes('not found') || lower.includes('relay')) {
    return 'No se pudo contactar la función de pagos. Deployá create-mp-subscription y ejecutá 023_mercadopago_billing.sql'
  }
  return message || fallback
}

async function readFunctionPayload(
  data: unknown,
  error: { message?: string; context?: Response } | null,
): Promise<Record<string, unknown> | null> {
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    return data as Record<string, unknown>
  }
  if (typeof data === 'string' && data.trim()) {
    try {
      return JSON.parse(data) as Record<string, unknown>
    } catch {
      // continue
    }
  }
  if (error?.context) {
    try {
      const text = await error.context.clone().text()
      if (text.trim()) return JSON.parse(text) as Record<string, unknown>
    } catch {
      // ignore
    }
  }
  return null
}

export async function createMercadoPagoCheckout(input?: {
  payerEmail?: string
}): Promise<CreateCheckoutResult> {
  const token = getStaffSessionToken()
  if (!token) return { ok: false, error: 'Tenés que iniciar sesión' }

  const client = requireSupabase()
  const { data, error } = await client.functions.invoke('create-mp-subscription', {
    body: {
      payer_email: input?.payerEmail ?? null,
    },
    headers: {
      'x-staff-session': token,
    },
  })

  const payload = await readFunctionPayload(data, error)
  if (payload?.ok && payload.already_active) {
    return {
      ok: true,
      alreadyActive: true,
      subscriptionEndsAt:
        typeof payload.subscription_ends_at === 'string' ? payload.subscription_ends_at : null,
      message: typeof payload.message === 'string' ? payload.message : 'Pro ya activo',
    }
  }
  if (payload?.ok && typeof payload.checkout_url === 'string') {
    return {
      ok: true,
      alreadyActive: false,
      checkoutUrl: payload.checkout_url,
      mpPreapprovalId: String(payload.mp_preapproval_id ?? ''),
    }
  }
  if (payload?.error) {
    return { ok: false, error: friendlyBillingError(String(payload.error), 'No se pudo iniciar el pago') }
  }
  if (error) {
    return {
      ok: false,
      error: friendlyBillingError(error.message ?? '', 'No se pudo iniciar el pago'),
    }
  }
  return { ok: false, error: 'No se pudo iniciar el pago' }
}

/** MP a veces devuelve `?billing=return?preapproval_id=...` (doble ?). */
export function parseBillingReturnSearch(search: string): {
  isReturn: boolean
  preapprovalId: string | null
} {
  const raw = search.startsWith('?') ? search.slice(1) : search
  const fixed = raw
    .replace(/\?preapproval_id=/gi, '&preapproval_id=')
    .replace(/\?preapprovalId=/gi, '&preapprovalId=')
  const params = new URLSearchParams(fixed)
  const billing = params.get('billing')
  const preapprovalId =
    params.get('preapproval_id') ||
    params.get('preapprovalId') ||
    (billing?.includes('preapproval_id=')
      ? billing.split(/preapproval_id=/i)[1]?.split('&')[0] ?? null
      : null)
  const isReturn =
    billing === 'return' ||
    Boolean(billing?.startsWith('return')) ||
    Boolean(preapprovalId)
  return { isReturn, preapprovalId: preapprovalId?.trim() || null }
}

export async function cancelMercadoPagoSubscription(): Promise<{
  ok: boolean
  alreadyCancelled?: boolean
  message?: string
  subscriptionEndsAt?: string | null
  error?: string
}> {
  const token = getStaffSessionToken()
  if (!token) return { ok: false, error: 'Tenés que iniciar sesión' }

  const client = requireSupabase()
  const { data, error } = await client.functions.invoke('cancel-mp-subscription', {
    body: {},
    headers: { 'x-staff-session': token },
  })

  const payload = await readFunctionPayload(data, error)
  if (payload?.ok) {
    return {
      ok: true,
      alreadyCancelled: Boolean(payload.already_cancelled),
      message: typeof payload.message === 'string' ? payload.message : 'Suscripción cancelada',
      subscriptionEndsAt:
        typeof payload.subscription_ends_at === 'string' ? payload.subscription_ends_at : null,
    }
  }
  if (payload?.error) {
    return {
      ok: false,
      error: friendlyBillingError(String(payload.error), 'No se pudo cancelar la suscripción'),
    }
  }
  if (error) {
    return {
      ok: false,
      error: friendlyBillingError(error.message ?? '', 'No se pudo cancelar la suscripción'),
    }
  }
  return { ok: false, error: 'No se pudo cancelar la suscripción' }
}

export async function syncMercadoPagoSubscription(preapprovalId: string): Promise<{
  ok: boolean
  activated?: boolean
  status?: string
  error?: string
}> {
  const token = getStaffSessionToken()
  if (!token) return { ok: false, error: 'Tenés que iniciar sesión' }

  const client = requireSupabase()
  const { data, error } = await client.functions.invoke('sync-mp-subscription', {
    body: { preapproval_id: preapprovalId },
    headers: { 'x-staff-session': token },
  })

  const payload = await readFunctionPayload(data, error)
  if (payload?.ok) {
    return {
      ok: true,
      activated: Boolean(payload.activated),
      status: typeof payload.status === 'string' ? payload.status : undefined,
    }
  }
  if (payload?.error) {
    return { ok: false, error: friendlyBillingError(String(payload.error), 'No se pudo confirmar el pago') }
  }
  if (error) {
    return {
      ok: false,
      error: friendlyBillingError(error.message ?? '', 'No se pudo confirmar el pago'),
    }
  }
  return { ok: false, error: 'No se pudo confirmar el pago' }
}

export async function fetchBillingStatus(): Promise<BillingStatus> {
  const client = requireSupabase()
  const { data, error } = await client.rpc('get_billing_status')
  if (error) {
    throw new Error(
      error.message.includes('get_billing_status')
        ? 'Falta ejecutar supabase/migrations/023_mercadopago_billing.sql'
        : error.message,
    )
  }
  const raw = (data ?? {}) as Record<string, unknown>
  const latestRaw =
    raw.latest && typeof raw.latest === 'object' && !Array.isArray(raw.latest)
      ? (raw.latest as Record<string, unknown>)
      : null

  return {
    plan: typeof raw.plan === 'string' ? raw.plan : null,
    subscriptionStatus: typeof raw.subscription_status === 'string' ? raw.subscription_status : null,
    subscriptionEndsAt: typeof raw.subscription_ends_at === 'string' ? raw.subscription_ends_at : null,
    mpPreapprovalId: typeof raw.mp_preapproval_id === 'string' ? raw.mp_preapproval_id : null,
    latest: latestRaw
      ? {
          id: String(latestRaw.id),
          status: String(latestRaw.status ?? ''),
          mpPreapprovalId:
            typeof latestRaw.mp_preapproval_id === 'string' ? latestRaw.mp_preapproval_id : null,
          payerEmail: typeof latestRaw.payer_email === 'string' ? latestRaw.payer_email : null,
          currentPeriodEndsAt:
            typeof latestRaw.current_period_ends_at === 'string'
              ? latestRaw.current_period_ends_at
              : null,
          lastPaymentAt:
            typeof latestRaw.last_payment_at === 'string' ? latestRaw.last_payment_at : null,
          checkoutUrl: typeof latestRaw.checkout_url === 'string' ? latestRaw.checkout_url : null,
          updatedAt: String(latestRaw.updated_at ?? ''),
        }
      : null,
  }
}

export function subscriptionStatusLabel(
  status: string | null | undefined,
  lang: 'es' | 'en' = 'es',
): string {
  if (lang === 'en') {
    switch (status) {
      case 'authorized':
        return 'Active'
      case 'pending':
        return 'Payment pending'
      case 'paused':
        return 'Paused'
      case 'cancelled':
        return 'Cancelled'
      default:
        return 'No online subscription'
    }
  }
  switch (status) {
    case 'authorized':
      return 'Activa'
    case 'pending':
      return 'Pago pendiente'
    case 'paused':
      return 'Pausada'
    case 'cancelled':
      return 'Cancelada'
    default:
      return 'Sin suscripción online'
  }
}
