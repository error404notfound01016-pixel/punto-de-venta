import { useCallback, useMemo } from 'react'
import { useAuth } from './auth-context'
import { roleAllows, type AccessArea } from './lib/permissions'
import { useSettings } from './settings-context'

/** Permisos efectivos: admin = todo; cajero = cashierPermissions del negocio. */
export function useCanAccess() {
  const { staff } = useAuth()
  const { settings } = useSettings()
  const role = staff?.role
  const permissions = useMemo(
    () => settings.cashierPermissions,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(settings.cashierPermissions)],
  )

  return useCallback((area: AccessArea) => roleAllows(role, area, permissions), [role, permissions])
}
