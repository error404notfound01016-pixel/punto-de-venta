import { useEffect, useMemo, useState } from 'react'
import { useT } from '../i18n-context'
import { productMatches } from '../lib/catalog'
import { clearInventoryDraft, loadInventoryDraft, saveInventoryDraft } from '../lib/inventory-draft'
import { applyInventoryCount } from '../lib/stock-api'
import { cn } from '../lib/cn'
import { btnGhost, btnPrimary, chip, fieldInput, fieldLabel, panel } from '../lib/ui'
import { useStore } from '../store-context'
import { useEntitlements } from '../use-entitlements'
import type { Product } from '../types'

export function InventoryView() {
  const t = useT()
  const { products, refresh, busy } = useStore()
  const entitlements = useEntitlements()
  const canInventory = entitlements.can('inventory')
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<string | 'all'>('all')
  const [diffsOnly, setDiffsOnly] = useState(false)
  const [uncountedOnly, setUncountedOnly] = useState(false)
  const [draft, setDraft] = useState<Record<string, string>>(() => loadInventoryDraft())
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    saveInventoryDraft(draft)
  }, [draft])

  const categories = useMemo(() => {
    const set = new Set<string>()
    for (const product of products) {
      if (product.category) set.add(product.category)
    }
    return [...set].sort((a, b) => a.localeCompare(b, 'es'))
  }, [products])

  const rows = useMemo(() => {
    return products
      .filter((product) => (category === 'all' ? true : product.category === category))
      .filter((product) => productMatches(product, query))
      .map((product) => {
        const raw = draft[product.id]
        const counted = raw === undefined || raw === '' ? null : Number(raw)
        const valid = counted != null && Number.isInteger(counted) && counted >= 0
        const diff = valid ? counted - product.stock : null
        return { product, raw: raw ?? '', counted, valid, diff }
      })
      .filter((row) => (uncountedOnly ? row.counted == null : true))
      .filter((row) => (diffsOnly ? row.diff != null && row.diff !== 0 : true))
      .sort((a, b) => a.product.name.localeCompare(b.product.name, 'es'))
  }, [products, category, query, draft, diffsOnly, uncountedOnly])

  const countedLines = useMemo(() => {
    const lines: { productId: string; counted: number; product: Product; diff: number }[] = []
    for (const product of products) {
      const raw = draft[product.id]
      if (raw === undefined || raw === '') continue
      const counted = Number(raw)
      if (!Number.isInteger(counted) || counted < 0) continue
      lines.push({
        productId: product.id,
        counted,
        product,
        diff: counted - product.stock,
      })
    }
    return lines
  }, [products, draft])

  const diffLines = countedLines.filter((line) => line.diff !== 0)
  const locked = busy || saving || !canInventory

  const setCounted = (productId: string, value: string) => {
    const next = value.replace(/\D/g, '')
    setDraft((current) => {
      const copy = { ...current }
      if (next === '') delete copy[productId]
      else copy[productId] = next
      return copy
    })
    setNotice(null)
    setError(null)
  }

  const fillSystemStock = () => {
    const next: Record<string, string> = { ...draft }
    for (const product of products) {
      if (category !== 'all' && product.category !== category) continue
      if (!productMatches(product, query)) continue
      if (next[product.id] != null && next[product.id] !== '') continue
      next[product.id] = String(product.stock)
    }
    setDraft(next)
  }

  const clearDraft = () => {
    const accepted = window.confirm(t('inventory.clearConfirm'))
    if (!accepted) return
    setDraft({})
    clearInventoryDraft()
    setNotice(null)
    setError(null)
  }

  const apply = async () => {
    if (locked) return
    if (countedLines.length === 0) {
      setError(t('inventory.countAtLeastOne'))
      return
    }
    if (reason.trim().length < 3) {
      setError(t('voidSale.reasonShort'))
      return
    }
    if (diffLines.length === 0) {
      setError(t('inventory.noDiffsToApply'))
      return
    }
    const accepted = window.confirm(
      t('inventory.applyConfirm', {
        count: diffLines.length,
        plural: diffLines.length === 1 ? '' : 's',
      }),
    )
    if (!accepted) return

    setSaving(true)
    setError(null)
    try {
      const result = await applyInventoryCount(
        countedLines.map((line) => ({ productId: line.productId, counted: line.counted })),
        reason.trim(),
      )
      await refresh()
      const remaining: Record<string, string> = {}
      for (const [id, value] of Object.entries(draft)) {
        if (!countedLines.some((line) => line.productId === id)) remaining[id] = value
      }
      setDraft(remaining)
      setReason('')
      setNotice(
        t('inventory.applied', {
          adjusted: result.adjusted,
          adjPlural: result.adjusted === 1 ? '' : 's',
          unchanged: result.unchanged,
        }),
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : t('inventory.applyFailed'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">{t('inventory.title')}</h1>
          <p className="max-w-[52ch] text-sm text-muted">{t('inventory.help')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btnGhost()} disabled={locked} onClick={fillSystemStock}>
            {t('inventory.fillEmpty')}
          </button>
          <button type="button" className={btnGhost()} disabled={locked} onClick={clearDraft}>
            {t('inventory.clearCounts')}
          </button>
        </div>
      </div>

      {!canInventory && (
        <p className="rounded-[10px] bg-amber-soft px-2.5 py-2 text-sm text-amber" role="status">
          {entitlements.upgradeMessage('inventory')} {t('billing.checkPlan')}
        </p>
      )}

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        <p className={panel('px-3.5 py-3')}>
          <span className="block text-[13px] text-muted">{t('inventory.counted')}</span>
          <strong className="mt-0.5 block text-2xl tabular-nums">{countedLines.length}</strong>
        </p>
        <p className={panel('px-3.5 py-3')}>
          <span className="block text-[13px] text-muted">{t('inventory.withDiff')}</span>
          <strong className="mt-0.5 block text-2xl tabular-nums">{diffLines.length}</strong>
        </p>
        <p className={panel('px-3.5 py-3')}>
          <span className="block text-[13px] text-muted">{t('inventory.pending')}</span>
          <strong className="mt-0.5 block text-2xl tabular-nums">
            {Math.max(0, products.length - countedLines.length)}
          </strong>
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <label className={fieldLabel('min-w-[180px] flex-1')}>
          {t('common.search')}
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('products.nameOrCode')}
            className={fieldInput()}
          />
        </label>
        <label className={fieldLabel('min-w-[140px]')}>
          {t('inventory.category')}
          <select
            value={category}
            onChange={(event) => setCategory(event.target.value === 'all' ? 'all' : event.target.value)}
            className={fieldInput()}
          >
            <option value="all">{t('common.all')}</option>
            {categories.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          aria-pressed={diffsOnly}
          className={chip(diffsOnly, 'h-11 rounded-xl px-3.5 font-bold')}
          onClick={() => setDiffsOnly((value) => !value)}
        >
          {t('inventory.onlyDiff')}
        </button>
        <button
          type="button"
          aria-pressed={uncountedOnly}
          className={chip(uncountedOnly, 'h-11 rounded-xl px-3.5 font-bold')}
          onClick={() => setUncountedOnly((value) => !value)}
        >
          {t('inventory.uncounted')}
        </button>
      </div>

      {notice && (
        <p className="rounded-[10px] bg-brand-soft px-2.5 py-2 text-brand-dark" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="rounded-[10px] bg-danger-soft px-2.5 py-2 text-danger" role="alert">
          {error}
        </p>
      )}

      <div className="min-h-0 flex-1 overflow-auto">
        {rows.length === 0 ? (
          <p className="px-2 py-6 text-muted">{t('inventory.noProductsFiltered')}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {rows.map(({ product, raw, diff }) => (
              <li
                key={product.id}
                className="grid grid-cols-1 items-center gap-2 rounded-2xl border border-line bg-card px-3.5 py-3 sm:grid-cols-[minmax(0,1fr)_90px_110px_90px]"
              >
                <span className="min-w-0">
                  <strong className="block wrap-break-word">{product.name}</strong>
                  <small className="text-xs text-muted">
                    {product.barcode} · {product.category}
                  </small>
                </span>
                <span className="text-sm">
                  <span className="block text-xs text-muted">{t('inventory.system')}</span>
                  <strong className="tabular-nums">{product.stock}</strong>
                </span>
                <label className="text-sm">
                  <span className="block text-xs text-muted">{t('inventory.countedCol')}</span>
                  <input
                    value={raw}
                    onChange={(event) => setCounted(product.id, event.target.value)}
                    inputMode="numeric"
                    placeholder="—"
                    disabled={locked}
                    className={fieldInput('py-1.5')}
                  />
                </label>
                <span className="text-sm">
                  <span className="block text-xs text-muted">{t('inventory.diff')}</span>
                  <strong
                    className={cn(
                      'tabular-nums',
                      diff == null
                        ? 'text-muted'
                        : diff === 0
                          ? 'text-brand-dark'
                          : diff > 0
                            ? 'text-brand-dark'
                            : 'text-danger',
                    )}
                  >
                    {diff == null ? '—' : diff > 0 ? `+${diff}` : String(diff)}
                  </strong>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className={panel('flex flex-col gap-3 p-4')}>
        <label className={fieldLabel()}>
          {t('inventory.reason')}
          <input
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={200}
            placeholder={t('inventory.reasonPlaceholder')}
            disabled={locked}
            className={fieldInput()}
          />
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <p className="mr-auto text-sm text-muted">
            {diffLines.length === 0
              ? t('inventory.noDiffsFooter')
              : t('inventory.willAdjust', {
                  count: diffLines.length,
                  plural: diffLines.length === 1 ? '' : 's',
                })}
          </p>
          <button
            type="button"
            className={btnPrimary('min-h-11')}
            disabled={locked || diffLines.length === 0}
            onClick={() => void apply()}
          >
            {saving ? t('inventory.applying') : t('inventory.apply')}
          </button>
        </div>
      </div>
    </div>
  )
}
