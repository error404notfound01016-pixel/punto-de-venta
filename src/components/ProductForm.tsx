import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react'
import { useT } from '../i18n-context'
import { normalizeCategoryName } from '../lib/settings'
import { useEscape, useScrollLock } from '../lib/useDialog'
import { btnDanger, btnGhost, btnPrimary, fieldInput, fieldLabel } from '../lib/ui'
import { useSettings } from '../settings-context'
import type { Product, ProductInput } from '../types'

type ProductFormProps = {
  initial?: Partial<Product>
  title: string
  submitLabel: string
  categories: string[]
  onClose: () => void
  onSubmit: (input: ProductInput) => Promise<string | null> | string | null
  onDelete?: () => void | Promise<void>
  onAdjustStock?: () => void
  busy?: boolean
}

export function ProductForm({
  initial,
  title,
  submitLabel,
  categories,
  onClose,
  onSubmit,
  onDelete,
  onAdjustStock,
  busy = false,
}: ProductFormProps) {
  const titleId = useId()
  const t = useT()
  const { settings, updateSettings } = useSettings()
  const [name, setName] = useState(initial?.name ?? '')
  const [barcode, setBarcode] = useState(initial?.barcode ?? '')
  const [category, setCategory] = useState(
    () => normalizeCategoryName(initial?.category ?? '') || settings.defaultCategory,
  )
  const [price, setPrice] = useState(initial?.price != null ? String(initial.price) : '')
  const [stock, setStock] = useState(
    initial?.stock != null ? String(initial.stock) : String(settings.defaultStock),
  )
  const [lowStockThreshold, setLowStockThreshold] = useState(
    initial?.lowStockThreshold != null
      ? String(initial.lowStockThreshold)
      : String(settings.lowStockThreshold),
  )
  const [options, setOptions] = useState(() => buildCategoryOptions(categories, category))
  const [addingCategory, setAddingCategory] = useState(false)
  const [categoryDraft, setCategoryDraft] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const categoryInputRef = useRef<HTMLInputElement>(null)
  const addingRef = useRef(false)
  const locked = busy || saving

  addingRef.current = addingCategory

  useEffect(() => {
    if (!addingCategory) return
    categoryInputRef.current?.focus()
  }, [addingCategory])

  const sortedOptions = useMemo(
    () => [...options].sort((a, b) => a.localeCompare(b, 'es')),
    [options],
  )

  const cancelAddCategory = useCallback(() => {
    setAddingCategory(false)
    setCategoryDraft('')
    setError(null)
  }, [])

  const handleEscape = useCallback(() => {
    if (addingRef.current) {
      cancelAddCategory()
      return
    }
    onClose()
  }, [cancelAddCategory, onClose])

  useEscape(handleEscape)
  useScrollLock()

  const confirmAddCategory = () => {
    if (locked) return
    const next = normalizeCategoryName(categoryDraft)
    if (!next) {
      setError(t('productForm.categoryNameRequired'))
      return
    }
    const exists = options.some((item) => item.toLowerCase() === next.toLowerCase())
    const matched = options.find((item) => item.toLowerCase() === next.toLowerCase())
    const chosen = matched ?? next
    if (!exists) {
      setOptions((current) => [...current, next])
      if (!settings.suggestedCategories.some((item) => item.toLowerCase() === next.toLowerCase())) {
        void updateSettings({
          ...settings,
          suggestedCategories: [...settings.suggestedCategories, next].sort((a, b) =>
            a.localeCompare(b, 'es'),
          ),
        }).catch(() => {
          // La categoría queda en el formulario igual; el producto se puede guardar.
        })
      }
    }
    setCategory(chosen)
    setAddingCategory(false)
    setCategoryDraft('')
    setError(null)
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (locked) return
    if (addingCategory) {
      confirmAddCategory()
      return
    }
    const parsedPrice = parsePrice(price)
    const parsedStock = parseStock(stock)
    const parsedLowStock = parseStock(lowStockThreshold)
    if (!name.trim()) {
      setError(t('productForm.nameRequired'))
      return
    }
    if (!barcode.trim()) {
      setError(t('productForm.barcodeRequired'))
      return
    }
    if (!normalizeCategoryName(category)) {
      setError(t('productForm.categoryRequired'))
      return
    }
    if (parsedPrice == null) {
      setError(t('productForm.priceRequired'))
      return
    }
    if (parsedStock == null) {
      setError(t('productForm.stockInteger'))
      return
    }
    if (parsedLowStock == null) {
      setError(t('productForm.lowStockInteger'))
      return
    }
    setSaving(true)
    void Promise.resolve(
      onSubmit({
        id: initial?.id,
        name,
        barcode,
        category,
        price: parsedPrice,
        stock: parsedStock,
        lowStockThreshold: parsedLowStock,
      }),
    )
      .then((message) => {
        if (message) setError(message)
      })
      .finally(() => setSaving(false))
  }

  return (
    <div className="fixed inset-0 z-20 grid place-items-center bg-ink/50 p-4">
      <div
        className="max-h-[min(92vh,820px)] w-full max-w-[480px] overflow-auto rounded-2xl border border-line bg-card p-5 shadow-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <h2 id={titleId} className="text-xl font-bold tracking-tight">
          {title}
        </h2>
        <form className="mt-3.5 flex flex-col gap-3" onSubmit={handleSubmit}>
          <label className={fieldLabel()}>
            {t('productForm.name')}
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={80}
              autoFocus
              className={fieldInput()}
            />
          </label>
          <label className={fieldLabel()}>
            {t('productForm.barcode')}
            <input
              value={barcode}
              onChange={(event) => setBarcode(event.target.value)}
              inputMode="numeric"
              autoComplete="off"
              spellCheck={false}
              maxLength={32}
              className={fieldInput()}
            />
          </label>

          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] text-muted">{t('productForm.category')}</span>
            {addingCategory ? (
              <div className="flex flex-wrap gap-2">
                <input
                  ref={categoryInputRef}
                  value={categoryDraft}
                  onChange={(event) => setCategoryDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      confirmAddCategory()
                    }
                  }}
                  maxLength={40}
                  placeholder={t('productForm.newCategory')}
                  autoFocus
                  className={fieldInput('min-w-[160px] flex-1')}
                />
                <button
                  type="button"
                  className={btnPrimary('min-h-11 px-3.5')}
                  disabled={locked}
                  onClick={confirmAddCategory}
                >
                  {t('common.add')}
                </button>
                <button
                  type="button"
                  className={btnGhost('min-h-11')}
                  disabled={locked}
                  onClick={cancelAddCategory}
                >
                  {t('common.cancel')}
                </button>
              </div>
            ) : (
              <div className="flex gap-2">
                <select
                  value={category}
                  onChange={(event) => setCategory(event.target.value)}
                  className={fieldInput('flex-1')}
                >
                  {sortedOptions.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className={btnGhost('size-11 shrink-0 px-0 text-xl leading-none')}
                  disabled={locked}
                  aria-label={t('productForm.newCategory')}
                  title={t('productForm.newCategory')}
                  onClick={() => {
                    setAddingCategory(true)
                    setCategoryDraft('')
                    setError(null)
                  }}
                >
                  +
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <label className={fieldLabel()}>
              {t('productForm.price')}
              <input
                value={price}
                onChange={(event) => setPrice(event.target.value)}
                inputMode="decimal"
                placeholder="2500"
                className={fieldInput()}
              />
            </label>
            <label className={fieldLabel()}>
              {t('productForm.stock')}
              <input
                value={stock}
                onChange={(event) => setStock(event.target.value)}
                inputMode="numeric"
                className={fieldInput()}
              />
            </label>
          </div>
          {onAdjustStock && (
            <button
              type="button"
              className={btnGhost('self-start')}
              disabled={locked}
              onClick={onAdjustStock}
            >
              {t('productForm.adjustLink')}
            </button>
          )}
          <p className="text-xs text-muted">{t('productForm.stockHelp')}</p>
          <label className={fieldLabel()}>
            {t('productForm.lowStockAlert')}
            <input
              value={lowStockThreshold}
              onChange={(event) => setLowStockThreshold(event.target.value)}
              inputMode="numeric"
              className={fieldInput()}
            />
            <span className="text-xs text-muted">{t('productForm.lowStockHelp')}</span>
          </label>
          {error && (
            <p className="rounded-[10px] bg-danger-soft px-2.5 py-2 text-danger" role="alert">
              {error}
            </p>
          )}
          <div className="mt-1 flex items-center gap-2.5">
            {onDelete && (
              <button
                type="button"
                className={btnDanger('mr-auto')}
                disabled={locked}
                onClick={() => void onDelete()}
              >
                {t('productForm.remove')}
              </button>
            )}
            <button type="button" className={btnGhost()} disabled={locked} onClick={onClose}>
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              className={btnPrimary('min-h-12 flex-1')}
              disabled={locked || addingCategory}
            >
              {saving ? t('common.saving') : submitLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

function buildCategoryOptions(categories: string[], current: string): string[] {
  const seen = new Set<string>()
  const list: string[] = []
  for (const item of [...categories, current]) {
    const name = normalizeCategoryName(item)
    if (!name) continue
    const key = name.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    list.push(name)
  }
  return list.length > 0 ? list : ['General']
}

function parsePrice(raw: string): number | null {
  const normalized = raw.trim().replace(/\s/g, '').replace(',', '.')
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null
  return Number(normalized)
}

function parseStock(raw: string): number | null {
  const normalized = raw.trim()
  if (!/^\d+$/.test(normalized)) return null
  return Number(normalized)
}
