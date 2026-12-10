/** Helpers compartidos Mercado Pago (Edge Functions). */

export type MpPreapproval = {
  id?: string
  status?: string
  init_point?: string
  sandbox_init_point?: string
  external_reference?: string
  payer_email?: string
  preapproval_plan_id?: string
  next_payment_date?: string
  date_created?: string
  auto_recurring?: {
    frequency?: number
    frequency_type?: string
    transaction_amount?: number
    currency_id?: string
    start_date?: string
    end_date?: string
  }
  summarized?: {
    last_charged_date?: string
    next_payment_date?: string
  }
}

export type NormalizedSubscriptionStatus = "pending" | "authorized" | "paused" | "cancelled"

export function mapMpStatus(raw: string | null | undefined): NormalizedSubscriptionStatus {
  const status = String(raw ?? "").toLowerCase()
  if (status === "authorized" || status === "active") return "authorized"
  if (status === "paused") return "paused"
  if (status === "cancelled" || status === "canceled") return "cancelled"
  return "pending"
}

export function periodEndsAtFromPreapproval(preapproval: MpPreapproval, now = new Date()): string {
  const next =
    preapproval.summarized?.next_payment_date ||
    preapproval.next_payment_date ||
    preapproval.auto_recurring?.end_date
  if (next && !Number.isNaN(Date.parse(next))) return new Date(next).toISOString()
  const ends = new Date(now)
  ends.setUTCMonth(ends.getUTCMonth() + 1)
  return ends.toISOString()
}

export function eventIdForWebhook(input: {
  topic: string
  id?: string | number | null
  action?: string | null
  dataId?: string | number | null
}): string {
  const parts = [
    input.topic,
    input.action ?? "",
    input.id != null ? String(input.id) : "",
    input.dataId != null ? String(input.dataId) : "",
  ]
  return parts.filter(Boolean).join(":")
}

export async function mpFetch<T>(
  path: string,
  accessToken: string,
  init?: RequestInit,
): Promise<{ ok: boolean; status: number; data: T | null; rawText: string }> {
  const res = await fetch(`https://api.mercadopago.com${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(init?.headers ?? {}),
    },
  })
  const rawText = await res.text()
  let data: T | null = null
  try {
    data = rawText ? (JSON.parse(rawText) as T) : null
  } catch {
    data = null
  }
  return { ok: res.ok, status: res.status, data, rawText }
}

export function checkoutUrlFromPreapproval(preapproval: MpPreapproval, useSandbox: boolean): string | null {
  if (useSandbox) {
    return preapproval.sandbox_init_point || preapproval.init_point || null
  }
  return preapproval.init_point || preapproval.sandbox_init_point || null
}

export function corsHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type, x-staff-session, x-signature, x-request-id",
    ...(extra ?? {}),
  }
}

export function jsonResponse(body: Record<string, unknown>, status = 200, extraHeaders?: Record<string, string>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(extraHeaders), "Content-Type": "application/json" },
  })
}
