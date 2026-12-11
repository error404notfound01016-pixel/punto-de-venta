import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../auth-context'
import { useI18n, useT } from '../i18n-context'
import { isValidPin, normalizePin, roleLabel, type StaffAdminRow, type StaffRole } from '../lib/auth'
import { useEntitlements } from '../use-entitlements'
import { listStaffAdmin, upsertStaff } from '../lib/auth-api'
import { btnGhost, btnPrimary, chip, fieldInput, fieldLabel } from '../lib/ui'

export function StaffUsersPanel() {
  const t = useT()
  const { lang } = useI18n()
  const { staff: current, busy: authBusy } = useAuth()
  const entitlements = useEntitlements()
  const [rows, setRows] = useState<StaffAdminRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [editing, setEditing] = useState<Partial<StaffAdminRow> | null>(null)
  const [pin, setPin] = useState('')
  const [saving, setSaving] = useState(false)
  const activeCount = rows.filter((row) => row.active).length
  const atStaffLimit =
    !entitlements.can('unlimited_staff') &&
    entitlements.staffLimit != null &&
    activeCount >= entitlements.staffLimit

  const refresh = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setRows(await listStaffAdmin())
    } catch (err) {
      setError(err instanceof Error ? err.message : t('staff.loadFailed'))
    } finally {
      setLoading(false)
    }
  }, [t])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const openCreate = () => {
    if (atStaffLimit) {
      setError(entitlements.upgradeMessage('unlimited_staff'))
      setNotice(null)
      return
    }
    setEditing({ name: '', role: 'cajero', active: true })
    setPin('')
    setError(null)
    setNotice(null)
  }

  const openEdit = (row: StaffAdminRow) => {
    setEditing(row)
    setPin('')
    setError(null)
    setNotice(null)
  }

  const save = () => {
    if (!editing || saving || authBusy) return
    const name = editing.name?.trim() ?? ''
    const role = (editing.role ?? 'cajero') as StaffRole
    if (!name) {
      setError(t('staff.nameRequired'))
      return
    }
    if (!editing.id && !isValidPin(pin)) {
      setError(t('staff.passwordRules'))
      return
    }
    if (pin && !isValidPin(pin)) {
      setError(t('staff.passwordRules'))
      return
    }
    setSaving(true)
    setError(null)
    void upsertStaff({
      id: editing.id,
      name,
      role,
      pin: pin || undefined,
      active: editing.active ?? true,
    })
      .then(async () => {
        setEditing(null)
        setPin('')
        setNotice(t('staff.saved'))
        await refresh()
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : t('staff.saveFailed'))
      })
      .finally(() => setSaving(false))
  }

  return (
    <div className="flex max-w-2xl flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">{t('staff.help')}</p>
        <button type="button" className={btnPrimary()} disabled={loading || saving} onClick={openCreate}>
          {t('staff.newUser')}
        </button>
      </div>
      {atStaffLimit && (
        <p className="rounded-[10px] bg-amber-soft px-2.5 py-2 text-sm text-amber" role="status">
          {entitlements.upgradeMessage('unlimited_staff')}
        </p>
      )}

      {loading ? (
        <p className="text-sm text-muted">{t('common.loading')}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {rows.map((row) => (
            <li key={row.id}>
              <button
                type="button"
                onClick={() => openEdit(row)}
                className="flex w-full items-center gap-3 rounded-2xl border border-line bg-white px-3.5 py-3 text-left hover:border-brand"
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <strong className="truncate">{row.name}</strong>
                  <span className="text-xs text-muted">
                    {roleLabel(row.role, lang)}
                    {row.id === current?.id ? ` · ${t('common.you')}` : ''}
                    {!row.active ? ` · ${t('common.inactive')}` : ''}
                  </span>
                </span>
                <span
                  className={
                    row.active
                      ? 'rounded-full bg-brand-soft px-2 py-1 text-xs font-bold text-brand-dark'
                      : 'rounded-full bg-paper px-2 py-1 text-xs font-bold text-muted'
                  }
                >
                  {row.active ? t('common.active') : t('common.inactiveLabel')}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {editing && (
        <div className="flex flex-col gap-3 rounded-2xl border border-line bg-paper p-4">
          <h3 className="font-bold">{editing.id ? t('staff.editUser') : t('staff.newUser')}</h3>
          <label className={fieldLabel()}>
            {t('common.name')}
            <input
              value={editing.name ?? ''}
              onChange={(event) => setEditing((current) => ({ ...current, name: event.target.value }))}
              maxLength={60}
              className={fieldInput()}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  save()
                }
              }}
            />
          </label>
          <div className="flex flex-col gap-2">
            <span className="text-[13px] text-muted">{t('staff.role')}</span>
            <div className="flex flex-wrap gap-2">
              {(['admin', 'cajero'] as StaffRole[]).map((role) => (
                <button
                  key={role}
                  type="button"
                  aria-pressed={editing.role === role}
                  className={chip(editing.role === role)}
                  onClick={() => setEditing((current) => ({ ...current, role }))}
                >
                  {roleLabel(role, lang)}
                </button>
              ))}
            </div>
          </div>
          <label className={fieldLabel()}>
            {editing.id ? t('staff.newPasswordOptional') : t('staff.password')}
            <input
              type="password"
              value={pin}
              onChange={(event) => setPin(normalizePin(event.target.value))}
              autoComplete="new-password"
              maxLength={32}
              className={fieldInput()}
              placeholder={editing.id ? t('staff.leaveBlank') : t('staff.passwordHint')}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  save()
                }
              }}
            />
          </label>
          {editing.id && (
            <label className="flex items-center gap-3 rounded-xl border border-line bg-white px-3.5 py-3">
              <input
                type="checkbox"
                checked={editing.active ?? true}
                onChange={(event) =>
                  setEditing((current) => ({ ...current, active: event.target.checked }))
                }
                className="size-4 accent-brand"
              />
              <span className="text-sm">{t('common.active')}</span>
            </label>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              className={btnGhost()}
              disabled={saving}
              onClick={() => {
                setEditing(null)
                setPin('')
              }}
            >
              {t('common.cancel')}
            </button>
            <button type="button" className={btnPrimary('flex-1')} disabled={saving} onClick={save}>
              {saving ? t('common.saving') : t('common.save')}
            </button>
          </div>
        </div>
      )}

      {notice && !editing && (
        <p className="text-sm font-semibold text-brand-dark">{notice}</p>
      )}
      {error && (
        <p className="rounded-[10px] bg-danger-soft px-2.5 py-2 text-danger" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
