import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from './database.types'

const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()
const SESSION_KEY = 'ventas.staffSession'

export const isSupabaseConfigured = Boolean(url && anonKey)

let staffSessionToken: string | null = null

try {
  staffSessionToken = localStorage.getItem(SESSION_KEY)
} catch {
  staffSessionToken = null
}

export function getStaffSessionToken(): string | null {
  return staffSessionToken
}

export function setStaffSessionToken(token: string | null) {
  staffSessionToken = token
  try {
    if (token) localStorage.setItem(SESSION_KEY, token)
    else localStorage.removeItem(SESSION_KEY)
  } catch {
    // La sesión sigue en memoria si el navegador no puede guardar.
  }
}

export const supabase: SupabaseClient<Database> | null = isSupabaseConfigured
  ? createClient<Database>(url!, anonKey!, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
      global: {
        fetch: (input, init) => {
          const headers = new Headers(init?.headers)
          if (staffSessionToken) headers.set('x-staff-session', staffSessionToken)
          return fetch(input, { ...init, headers })
        },
      },
    })
  : null

export function requireSupabase(): SupabaseClient<Database> {
  if (!supabase) {
    throw new Error('Falta configurar VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en .env.local')
  }
  return supabase
}
