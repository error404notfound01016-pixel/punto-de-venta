import type { StaffRole } from './auth'
import {
  DEFAULT_CASHIER_PERMISSIONS,
  normalizeCashierPermissions,
  type CashierPermissions,
} from './settings'

export type AccessArea =
  | 'caja'
  | 'ventas'
  | 'turnos'
  | 'reportes'
  | 'productos'
  | 'inventario'
  | 'config'
  | 'anularVentas'
  | 'stock'
  | 'productosEditar'

export function roleAllows(
  role: StaffRole | null | undefined,
  area: AccessArea,
  permissions: CashierPermissions | null | undefined = DEFAULT_CASHIER_PERMISSIONS,
): boolean {
  if (!role) return false
  if (role === 'admin') return true

  const p = normalizeCashierPermissions(permissions)
  switch (area) {
    case 'caja':
      return p.caja
    case 'ventas':
      return p.ventas || p.anularVentas
    case 'anularVentas':
      return p.anularVentas
    case 'turnos':
      return p.turnos
    case 'reportes':
      return p.reportes
    case 'productos':
      return p.productosVer || p.productosEditar
    case 'productosEditar':
      return p.productosEditar
    case 'stock':
      return p.stock
    case 'inventario':
      return p.inventario
    case 'config':
      return p.config
    default:
      return false
  }
}
