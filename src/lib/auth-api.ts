import {
  isStaffRole,
  isValidBusinessCode,
  isValidEmail,
  isValidPin,
  normalizeBusinessCodeInput,
  normalizeEmailInput,
  type AuthSession,
  type BusinessInfo,
  type StaffAdminRow,
  type StaffRole,
  type StaffUser,
} from './auth'
import { normalizeUiLanguage, type UiLanguage } from '../i18n/locales'
import { normalizeEntitlements } from './entitlements'
import { getStaffSessionToken, requireSupabase } from './supabase'

function friendlyAuthError(error: { message?: string } | null | undefined, fallback: string): string {
  const message = error?.message?.trim()
  if (!message) return fallback
  const clean = message.replace(/^ERROR:\s*/i, '').replace(/^[^:]+:\s*/, '')
  if (
    message.includes('list_staff_for_login') ||
    message.includes('create_business') ||
    message.includes('resolve_business') ||
    message.includes('businesses') ||
    ((message.includes('staff') || message.includes('function')) &&
      (message.includes('does not exist') || message.includes('Could not find')))
  ) {
    return 'Falta la migración multi-negocio. Ejecutá supabase/migrations/012_businesses.sql'
  }
  if (
    message.includes('PIN incorrecto') ||
    (message.toLowerCase().includes('contraseña') && message.toLowerCase().includes('incorrect'))
  ) {
    return 'Contraseña incorrecta'
  }
  if (
    message.includes('PIN tiene que') ||
    message.includes('contraseña tiene que') ||
    message.includes('Contraseña tiene que')
  ) {
    return 'La contraseña tiene que tener entre 4 y 32 caracteres, sin espacios'
  }
  if (message.includes('iniciar sesión')) return 'Tenés que iniciar sesión'
  if (message.includes('administrador')) return clean.includes('Solo') ? clean : 'Solo un administrador puede hacer eso'
  if (message.includes('Ya hay usuarios')) return 'Ya hay usuarios. Iniciá sesión con un administrador.'
  if (message.includes('Ya existe un negocio')) return 'Ya existe un negocio con ese código'
  if (message.includes('código del negocio')) return clean
  if (message.includes('al menos un administrador')) return 'Tiene que quedar al menos un administrador activo'
  if (
    message.includes('plan Pro') ||
    message.includes('acceso actual') ||
    message.includes('usuarios ilimitados') ||
    message.includes('usuarios activos')
  ) {
    return clean
  }
  if (message.includes('Usuario no encontrado')) return 'Usuario no encontrado'
  if (message.includes('duplicate key') || message.includes('staff_business_name_unique') || message.includes('staff_name_unique')) {
    return 'Ya existe un usuario con ese nombre'
  }
  return clean || fallback
}

function mapStaff(raw: Record<string, unknown>): StaffUser {
  const role = raw.role
  if (!isStaffRole(role)) throw new Error('Rol de usuario inválido')
  return {
    id: String(raw.id),
    name: String(raw.name),
    role,
    uiLanguage: normalizeUiLanguage(raw.ui_language ?? raw.uiLanguage),
  }
}

export async function updateOwnUiLanguage(language: UiLanguage): Promise<UiLanguage> {
  const token = getStaffSessionToken()
  if (!token) throw new Error('Tenés que iniciar sesión')
  const client = requireSupabase()
  const { data, error } = await client.rpc('update_own_ui_language', {
    p_language: language,
  })
  if (error) {
    if (
      error.message.includes('update_own_ui_language') ||
      error.code === '42883' ||
      error.message.toLowerCase().includes('could not find')
    ) {
      throw new Error('Falta la migración de idioma. Ejecutá supabase/migrations/025_staff_ui_language.sql')
    }
    throw new Error(friendlyAuthError(error, 'No se pudo guardar el idioma'))
  }
  return normalizeUiLanguage(data)
}

function mapBusiness(raw: unknown): BusinessInfo {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('La respuesta de negocio no es válida')
  }
  const payload = raw as Record<string, unknown>
  const code = normalizeBusinessCodeInput(String(payload.code ?? ''))
  if (!code) throw new Error('La respuesta de negocio no es válida')
  return {
    id: String(payload.id),
    code,
    name: String(payload.name ?? code),
  }
}

function mapSession(data: unknown): AuthSession {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('La respuesta de sesión no es válida')
  }
  const payload = data as Record<string, unknown>
  const staffRaw = payload.staff
  if (!staffRaw || typeof staffRaw !== 'object' || Array.isArray(staffRaw)) {
    throw new Error('La respuesta de sesión no es válida')
  }
  return {
    token: String(payload.token),
    expiresAt: String(payload.expires_at),
    staff: mapStaff(staffRaw as Record<string, unknown>),
    business: mapBusiness(payload.business),
    entitlements: normalizeEntitlements(payload.entitlements),
  }
}

export async function resolveBusiness(code: string): Promise<BusinessInfo | null> {
  const normalized = normalizeBusinessCodeInput(code)
  if (!isValidBusinessCode(normalized)) return null
  const client = requireSupabase()
  const { data, error } = await client.rpc('resolve_business', { p_code: normalized })
  if (error) throw new Error(friendlyAuthError(error, 'No se pudo validar el código'))
  if (data == null) return null
  return mapBusiness(data)
}

export async function listStaffForLogin(code: string): Promise<StaffUser[]> {
  const normalized = normalizeBusinessCodeInput(code)
  if (!isValidBusinessCode(normalized)) return []
  const client = requireSupabase()
  const { data, error } = await client.rpc('list_staff_for_login', { p_code: normalized })
  if (error) throw new Error(friendlyAuthError(error, 'No se pudieron cargar los usuarios'))
  if (!Array.isArray(data)) return []
  return data.map((item) => mapStaff(item as Record<string, unknown>))
}

export async function getBusinessRecoveryEmail(): Promise<string | null> {
  const client = requireSupabase()
  const { data, error } = await client.rpc('get_business_recovery_email')
  if (error) {
    if (
      error.message.includes('get_business_recovery_email') ||
      error.code === '42883' ||
      error.message.toLowerCase().includes('could not find')
    ) {
      throw new Error('Falta la migración de email. Ejecutá supabase/migrations/015_business_recovery_email.sql')
    }
    throw new Error(friendlyAuthError(error, 'No se pudo cargar el email de recuperación'))
  }
  if (data == null || data === '') return null
  return String(data)
}

export async function updateBusinessRecoveryEmail(email: string | null): Promise<string | null> {
  const normalized = email ? normalizeEmailInput(email) : ''
  if (normalized && !isValidEmail(normalized)) {
    throw new Error('Ingresá un email válido')
  }
  const client = requireSupabase()
  const { data, error } = await client.rpc('update_business_recovery_email', {
    p_email: normalized || null,
  })
  if (error) {
    if (
      error.message.includes('update_business_recovery_email') ||
      error.code === '42883' ||
      error.message.toLowerCase().includes('could not find')
    ) {
      throw new Error('Falta la migración de email. Ejecutá supabase/migrations/015_business_recovery_email.sql')
    }
    throw new Error(friendlyAuthError(error, 'No se pudo guardar el email de recuperación'))
  }
  if (data == null || data === '') return null
  return String(data)
}

export async function createBusiness(input: {
  code: string
  name: string
  adminName: string
  pin: string
  email?: string
}): Promise<AuthSession> {
  const code = normalizeBusinessCodeInput(input.code)
  if (!isValidBusinessCode(code)) {
    throw new Error('El código del negocio tiene que tener entre 3 y 16 letras o números')
  }
  if (!isValidPin(input.pin)) {
    throw new Error('La contraseña tiene que tener entre 4 y 32 caracteres, sin espacios')
  }
  const email = input.email ? normalizeEmailInput(input.email) : ''
  if (email && !isValidEmail(email)) throw new Error('Ingresá un email válido')
  const client = requireSupabase()
  const { data, error } = await client.rpc('create_business', {
    p_code: code,
    p_name: input.name,
    p_admin_name: input.adminName,
    p_pin: input.pin,
    p_email: email || null,
  })
  if (error) throw new Error(friendlyAuthError(error, 'No se pudo crear el negocio'))
  return mapSession(data)
}

export async function requestStaffPinReset(input: {
  businessCode: string
  staffId: string
}): Promise<{ sentTo: string }> {
  const code = normalizeBusinessCodeInput(input.businessCode)
  if (!isValidBusinessCode(code)) {
    throw new Error('El código del negocio tiene que tener entre 3 y 16 letras o números')
  }
  if (!input.staffId) throw new Error('Elegí un administrador')

  const client = requireSupabase()
  const { data, error } = await client.functions.invoke('reset-staff-pin', {
    body: {
      business_code: code,
      staff_id: input.staffId,
    },
  })

  const payload = await readFunctionPayload(data, error)
  if (payload?.ok && payload.sent_to) {
    return { sentTo: String(payload.sent_to) }
  }
  if (payload?.error) {
    throw new Error(String(payload.error))
  }
  if (error) {
    const message = error.message?.toLowerCase() ?? ''
    if (message.includes('404') || message.includes('not found') || message.includes('relay error')) {
      throw new Error(
        'No se pudo contactar la función de recuperación. Deployá reset-staff-pin y ejecutá 013_pin_reset_email.sql',
      )
    }
    throw new Error(friendlyAuthError(error, 'No se pudo enviar la contraseña'))
  }
  throw new Error('No se pudo enviar la contraseña')
}

async function readFunctionPayload(
  data: unknown,
  error: { message?: string; context?: Response } | null,
): Promise<{ ok?: boolean; sent_to?: string; error?: string } | null> {
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    return data as { ok?: boolean; sent_to?: string; error?: string }
  }
  if (typeof data === 'string' && data.trim()) {
    try {
      return JSON.parse(data) as { ok?: boolean; sent_to?: string; error?: string }
    } catch {
      // continue
    }
  }
  const response = error && 'context' in error ? error.context : null
  if (response && typeof response.json === 'function') {
    try {
      const cloned = typeof response.clone === 'function' ? response.clone() : response
      return (await cloned.json()) as { ok?: boolean; sent_to?: string; error?: string }
    } catch {
      // continue
    }
  }
  return null
}

export async function changeOwnPin(currentPin: string, newPin: string): Promise<void> {
  if (!isValidPin(currentPin) || !isValidPin(newPin)) {
    throw new Error('La contraseña tiene que tener entre 4 y 32 caracteres, sin espacios')
  }
  if (currentPin === newPin) {
    throw new Error('La contraseña nueva tiene que ser distinta a la actual')
  }
  const client = requireSupabase()
  const { error } = await client.rpc('change_own_pin', {
    p_current_pin: currentPin,
    p_new_pin: newPin,
  })
  if (error) {
    if (error.message.includes('change_own_pin') || error.code === '42883') {
      throw new Error('Falta la migración de contraseña. Ejecutá supabase/migrations/016_change_own_pin.sql')
    }
    if (error.message.includes('PIN actual incorrecto') || error.message.includes('contraseña actual')) {
      throw new Error('Contraseña actual incorrecta')
    }
    throw new Error(friendlyAuthError(error, 'No se pudo cambiar la contraseña'))
  }
}

export async function staffLogin(staffId: string, pin: string): Promise<AuthSession> {
  if (!isValidPin(pin)) {
    throw new Error('La contraseña tiene que tener entre 4 y 32 caracteres, sin espacios')
  }
  const client = requireSupabase()
  const { data, error } = await client.rpc('staff_login', {
    p_staff_id: staffId,
    p_pin: pin,
  })
  if (error) throw new Error(friendlyAuthError(error, 'No se pudo iniciar sesión'))
  return mapSession(data)
}

export async function staffLogout(): Promise<void> {
  const client = requireSupabase()
  const { error } = await client.rpc('staff_logout')
  if (error) throw new Error(friendlyAuthError(error, 'No se pudo cerrar sesión'))
}

export async function staffMe(): Promise<AuthSession | null> {
  const client = requireSupabase()
  const { data, error } = await client.rpc('staff_me')
  if (error) {
    if (
      error.message.toLowerCase().includes('staff') ||
      error.message.toLowerCase().includes('business') ||
      error.code === '42883' ||
      error.code === '42P01'
    ) {
      throw new Error('Falta la migración multi-negocio. Ejecutá supabase/migrations/012_businesses.sql')
    }
    throw new Error(friendlyAuthError(error, 'No se pudo validar la sesión'))
  }
  if (data == null) return null
  return mapSession(data)
}

export async function listStaffAdmin(): Promise<StaffAdminRow[]> {
  const client = requireSupabase()
  const { data, error } = await client.rpc('staff_list_admin')
  if (error) throw new Error(friendlyAuthError(error, 'No se pudieron cargar los usuarios'))
  if (!Array.isArray(data)) return []
  return data.map((item) => {
    const row = item as Record<string, unknown>
    const staff = mapStaff(row)
    return {
      ...staff,
      active: Boolean(row.active),
      createdAt: String(row.created_at),
    }
  })
}

export async function upsertStaff(input: {
  id?: string
  name: string
  role: StaffRole
  pin?: string
  active?: boolean
}): Promise<StaffAdminRow> {
  if (input.pin != null && input.pin !== '' && !isValidPin(input.pin)) {
    throw new Error('La contraseña tiene que tener entre 4 y 32 caracteres, sin espacios')
  }
  const client = requireSupabase()
  const { data, error } = await client.rpc('staff_upsert', {
    p_id: input.id ?? null,
    p_name: input.name,
    p_role: input.role,
    p_pin: input.pin && input.pin.length > 0 ? input.pin : null,
    p_active: input.active ?? true,
  })
  if (error) throw new Error(friendlyAuthError(error, 'No se pudo guardar el usuario'))
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('La respuesta del usuario no es válida')
  }
  const row = data as Record<string, unknown>
  const staff = mapStaff(row)
  return {
    ...staff,
    active: Boolean(row.active),
    createdAt: String(row.created_at),
  }
}
