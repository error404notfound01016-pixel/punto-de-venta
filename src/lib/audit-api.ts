import { requireSupabase } from './supabase'

export type AuditAction =
  | 'void_sale'
  | 'stock_adjust'
  | 'inventory_apply'
  | 'pin_change'
  | 'pin_reset'

export type AuditEvent = {
  id: string
  staffId: string | null
  staffName: string
  action: AuditAction
  summary: string
  details: Record<string, unknown>
  createdAt: string
}

const ACTION_LABELS: Record<AuditAction, string> = {
  void_sale: 'Anuló venta',
  stock_adjust: 'Ajuste de stock',
  inventory_apply: 'Inventario',
  pin_change: 'Cambió su contraseña',
  pin_reset: 'Reset de contraseña (email)',
}

export function auditActionLabel(action: string): string {
  if (action in ACTION_LABELS) return ACTION_LABELS[action as AuditAction]
  return action
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  return value as Record<string, unknown>
}

function mapEvent(raw: unknown): AuditEvent | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const row = raw as Record<string, unknown>
  const id = typeof row.id === 'string' ? row.id : ''
  const action = typeof row.action === 'string' ? row.action : ''
  if (!id || !action) return null
  return {
    id,
    staffId: typeof row.staff_id === 'string' ? row.staff_id : null,
    staffName: typeof row.staff_name === 'string' ? row.staff_name : '',
    action: action as AuditAction,
    summary: typeof row.summary === 'string' ? row.summary : '',
    details: asRecord(row.details),
    createdAt: typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
  }
}

function friendlyAuditError(error: { message?: string } | null | undefined, fallback: string): string {
  const message = error?.message?.trim()
  if (!message) return fallback
  const clean = message.replace(/^ERROR:\s*/i, '')
  if (
    message.includes('list_audit_events') ||
    message.includes('audit_events') ||
    ((message.includes('does not exist') || message.includes('function') || message.includes('relation')) &&
      message.toLowerCase().includes('audit'))
  ) {
    return 'Falta habilitar auditoría. Ejecutá supabase/migrations/017_audit_events.sql'
  }
  if (message.includes('plan Pro') || message.includes('auditoría es del plan')) {
    return clean.includes('Pro') ? clean : 'La auditoría es del plan Pro.'
  }
  if (message.includes('Solo un administrador') || message.includes('administrador')) {
    return 'Solo un administrador puede ver la auditoría'
  }
  if (message.includes('iniciar sesión')) return 'Tenés que iniciar sesión'
  return clean || fallback
}

export async function listAuditEvents(limit = 100): Promise<AuditEvent[]> {
  const client = requireSupabase()
  const { data, error } = await client.rpc('list_audit_events', { p_limit: limit })
  if (error) throw new Error(friendlyAuditError(error, 'No se pudo cargar la auditoría'))
  if (!Array.isArray(data)) return []
  return data.map(mapEvent).filter((row): row is AuditEvent => row !== null)
}
