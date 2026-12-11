import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { ProductForm } from './ProductForm'
import { ChargeDialog } from './ChargeDialog'
import { ScanToast, type ScanToastNotice } from './ScanToast'
import { useI18n, useT } from '../i18n-context'
import { cleanBarcode, isBarcodeQuery, productMatches } from '../lib/catalog'
import { formatMoney, isLowStock, itemCountLabel, stockLabel } from '../lib/format'
import { cn } from '../lib/cn'
import { mergeProductCategories } from '../lib/settings'
import { useKioskMode } from '../lib/useKioskMode'
import { btnGhost, btnPrimary, chip } from '../lib/ui'
import { useSettings } from '../settings-context'
import { useShift } from '../shift-context'
import { useStore } from '../store-context'
import { useEntitlements } from '../use-entitlements'
import type { Product } from '../types'

const SAMPLE_BARCODES = ['7791001000017', '7791001000062', '7791001000048']
const ALL_CATEGORY = 'Todas'

export function PosView({ onRequestOpenShift }: { onRequestOpenShift?: () => void }) {
  const scanId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const t = useT()
  const { lang } = useI18n()
  const { products, lines, total, itemCount, addToCart, setQty, removeFromCart, clearCart, saveProduct, busy } =
    useStore()
  const { settings } = useSettings()
  const { isOpen: shiftIsOpen } = useShift()
  const { subscriptionExpired, sellBlockedMessage } = useEntitlements()
  const shiftOpen = !settings.cashShiftsEnabled || shiftIsOpen
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState(ALL_CATEGORY)
  const [notice, setNotice] = useState<ScanToastNotice | null>(null)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [charging, setCharging] = useState(false)
  const [draftBarcode, setDraftBarcode] = useState<string | null>(null)
  const [confirmClear, setConfirmClear] = useState(false)
  const kioskEnabled = settings.kioskModeEnabled
  const kioskBlocked = charging || draftBarcode != null || confirmClear || subscriptionExpired

  const startCharge = useCallback(() => {
    if (subscriptionExpired) {
      setNotice({ tone: 'error', text: sellBlockedMessage ?? t('billing.sellBlocked') })
      return
    }
    if (settings.cashShiftsEnabled && !shiftIsOpen) {
      onRequestOpenShift?.()
      return
    }
    if (itemCount === 0) return
    setCharging(true)
  }, [
    itemCount,
    onRequestOpenShift,
    sellBlockedMessage,
    settings.cashShiftsEnabled,
    shiftIsOpen,
    subscriptionExpired,
    t,
  ])

  const startClear = useCallback(() => {
    if (itemCount === 0) return
    setConfirmClear(true)
  }, [itemCount])

  const { fullscreen, requestFullscreen, toggleFullscreen } = useKioskMode({
    enabled: kioskEnabled,
    inputRef,
    blocked: kioskBlocked,
    onCharge: startCharge,
    onClearCart: startClear,
  })

  const categories = mergeProductCategories(
    products.map((product) => product.category),
    settings.suggestedCategories,
  )
  const filterCategories = [...new Set(products.map((product) => product.category))].sort((a, b) =>
    a.localeCompare(b, 'es'),
  )
  const visible = products
    .filter((product) => (category === ALL_CATEGORY ? true : product.category === category))
    .filter((product) => productMatches(product, query))
    .sort((a, b) => {
      const aOut = a.stock <= 0 ? 1 : 0
      const bOut = b.stock <= 0 ? 1 : 0
      if (aOut !== bOut) return aOut - bOut
      return a.name.localeCompare(b.name, 'es')
    })
  const samples = SAMPLE_BARCODES.map((barcode) => products.find((product) => product.barcode === barcode)).filter(
    (product): product is Product => product != null,
  )
  const inCart = (productId: string) => lines.find((line) => line.product.id === productId)?.quantity ?? 0

  useEffect(() => {
    if (!activeId || !listRef.current) return
    const row = listRef.current.querySelector<HTMLElement>(`[data-id="${activeId}"]`)
    if (!row) return
    const listBox = listRef.current.getBoundingClientRect()
    const rowBox = row.getBoundingClientRect()
    if (rowBox.top < listBox.top) listRef.current.scrollTop -= listBox.top - rowBox.top
    else if (rowBox.bottom > listBox.bottom) listRef.current.scrollTop += rowBox.bottom - listBox.bottom
  }, [activeId, lines])

  const focusScan = () => inputRef.current?.focus()
  const clearNotice = useCallback(() => setNotice(null), [])

  const finishAdd = (product: Product) => {
    if (subscriptionExpired) {
      setNotice({ tone: 'error', text: sellBlockedMessage ?? t('billing.sellBlocked') })
      return false
    }
    const result = addToCart(product.id)
    if (!result.ok) {
      setNotice({ tone: 'error', text: result.error })
      return false
    }
    setNotice({ tone: 'ok', text: `${result.name} × ${result.quantity}` })
    setActiveId(product.id)
    return true
  }

  const submitQuery = (raw: string) => {
    const trimmed = raw.trim()
    if (!trimmed) return
    const compact = cleanBarcode(trimmed)
    const exact = products.find((product) => product.barcode === trimmed || product.barcode === compact)
    if (exact) {
      finishAdd(exact)
      setQuery('')
      focusScan()
      return
    }
    const matches = products.filter((product) => productMatches(product, trimmed))
    if (matches.length === 1) {
      finishAdd(matches[0])
      setQuery('')
      focusScan()
      return
    }
    if (isBarcodeQuery(trimmed)) {
      setNotice({
        tone: 'error',
        text: t('pos.unknownCode', { code: compact }),
        barcode: compact,
      })
      return
    }
    setNotice({
      tone: 'error',
      text: matches.length === 0 ? t('pos.noResults') : t('pos.multiMatch'),
    })
  }

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    submitQuery(query)
  }

  const changeQty = (product: Product, quantity: number) => {
    const result = setQty(product.id, quantity)
    if (!result.ok) setNotice({ tone: 'error', text: result.error })
    else if (result.quantity > 0) setActiveId(product.id)
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 max-md:pb-21">
      {settings.cashShiftsEnabled && !shiftIsOpen && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber bg-amber-soft px-3.5 py-3">
          <p className="text-sm text-amber">{t('pos.shiftClosed')}</p>
          <button
            type="button"
            data-kiosk-allow-focus
            className={btnPrimary('min-h-10')}
            onClick={() => onRequestOpenShift?.()}
          >
            {t('pos.openShift')}
          </button>
        </div>
      )}

      {subscriptionExpired && (
        <div className="rounded-2xl border border-amber/40 bg-amber-soft px-3.5 py-3 text-sm text-amber">
          {sellBlockedMessage ?? t('billing.sellBlocked')}
        </div>
      )}

      {kioskEnabled && !fullscreen && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-brand bg-brand-soft px-3.5 py-3">
          <p className="text-sm text-brand-dark">{t('pos.kioskOn')}</p>
          <button
            type="button"
            data-kiosk-allow-focus
            className={btnPrimary('min-h-10')}
            onClick={() => void requestFullscreen()}
          >
            {t('pos.fullscreen')}
          </button>
        </div>
      )}

      {kioskEnabled && fullscreen && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
          <span>{t('pos.kioskOn')}</span>
          <button
            type="button"
            data-kiosk-allow-focus
            className={btnGhost('min-h-9 px-3 text-xs')}
            onClick={() => void toggleFullscreen()}
          >
            {t('pos.exitFullscreen')}
          </button>
        </div>
      )}

      <form className="flex flex-col gap-1.5" onSubmit={onSubmit}>
        <label htmlFor={scanId} className="text-[13px] text-muted">
          {t('pos.scanProduct')}
        </label>
        <div className="relative flex items-center gap-2">
          <BarcodeIcon />
          <input
            id={scanId}
            ref={inputRef}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setNotice(null)
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return
              event.preventDefault()
              submitQuery(query)
            }}
            placeholder={t('pos.codeOrName')}
            autoFocus
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            className="h-13 min-w-0 flex-1 rounded-xl border border-line bg-white py-0 pr-3.5 pl-11 text-lg text-ink focus:border-brand focus:outline-2 focus:outline-brand-soft"
          />
          <button
            type="submit"
            data-kiosk-allow-focus
            className={btnPrimary('h-13 shrink-0 px-4.5')}
            disabled={subscriptionExpired}
          >
            {t('common.add')}
          </button>
        </div>
        {settings.showScanHints && samples.length > 0 && query === '' && itemCount === 0 && (
          <p className="text-[13px] text-muted">
            {t('pos.scanHint')}{' '}
            {samples.map((product, index) => (
              <span key={product.id}>
                {index > 0 ? ' · ' : null}
                <button
                  type="button"
                  className="text-brand underline"
                  onClick={() => submitQuery(product.barcode)}
                >
                  {product.barcode}
                </button>
              </span>
            ))}
          </p>
        )}
      </form>

      {notice && (
        <ScanToast
          notice={notice}
          durationMs={settings.scanToastMs}
          onClose={clearNotice}
          onLoadProduct={(barcode) => {
            setDraftBarcode(barcode)
            clearNotice()
          }}
        />
      )}

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 max-md:flex max-md:flex-col md:grid-cols-[minmax(0,1fr)_400px]">
        <section
          className="flex min-h-0 flex-col rounded-2xl border border-line bg-card shadow-panel max-md:order-2"
          aria-label={t('pos.products')}
        >
          <div className="flex flex-wrap gap-2 px-3 pt-3">
            <button
              type="button"
              aria-pressed={category === ALL_CATEGORY}
              className={chip(category === ALL_CATEGORY)}
              onClick={() => setCategory(ALL_CATEGORY)}
            >
              {t('common.all')}
            </button>
            {filterCategories.map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={category === item}
                className={chip(category === item)}
                onClick={() => setCategory(item)}
              >
                {item}
              </button>
            ))}
          </div>
          {visible.length === 0 ? (
            <p className="px-2 py-6 text-muted">{t('pos.noMatch')}</p>
          ) : (
            <div className="grid min-h-0 grid-cols-[repeat(auto-fill,minmax(168px,1fr))] gap-2.5 overflow-auto p-3 max-md:overflow-visible">
              {visible.map((product) => {
                const reserved = inCart(product.id)
                const blocked =
                  subscriptionExpired || product.stock <= 0 || reserved >= product.stock
                return (
                  <button
                    key={product.id}
                    type="button"
                    disabled={blocked}
                    onClick={() => {
                      finishAdd(product)
                      focusScan()
                    }}
                    className={cn(
                      'relative flex min-h-[118px] flex-col items-start gap-1.5 rounded-[14px] border border-line bg-white p-3 text-left',
                      'hover:border-brand disabled:opacity-55',
                      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
                    )}
                  >
                    {reserved > 0 && (
                      <span className="absolute top-2 right-2 grid h-[22px] min-w-[22px] place-items-center rounded-full bg-brand px-1.5 text-xs font-bold text-white">
                        {reserved}
                      </span>
                    )}
                    <small className="text-xs text-muted">{product.barcode}</small>
                    <strong className="text-[15px] leading-snug wrap-break-word">{product.name}</strong>
                    <span className="mt-auto flex w-full items-baseline justify-between gap-2">
                      <em className="not-italic font-bold tabular-nums text-brand-dark">{formatMoney(product.price)}</em>
                      <span className={cn('text-sm', isLowStock(product) ? 'text-amber' : 'text-muted')}>
                        {stockLabel(product.stock, product.lowStockThreshold, lang)}
                      </span>
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </section>

        <aside
          className="flex min-h-0 flex-col rounded-2xl border border-line bg-card shadow-panel max-md:order-1 max-md:max-h-[48vh]"
          aria-label={t('pos.currentTicket')}
        >
          <header className="flex items-center justify-between gap-2.5 px-4 py-3.5">
            <h2 className="text-xl font-bold tracking-tight">{t('pos.ticket')}</h2>
            <span className="text-sm text-muted">{itemCountLabel(itemCount, lang)}</span>
          </header>
          <div className="min-h-0 flex-1 overflow-auto px-2.5 max-md:overflow-visible" ref={listRef}>
            {lines.length === 0 ? (
              <p className="px-2 py-6 text-muted">{t('pos.emptyCart')}</p>
            ) : (
              lines.map((line) => (
                <div
                  key={line.product.id}
                  data-id={line.product.id}
                  className={cn(
                    'grid grid-cols-[minmax(0,1fr)_auto_auto_auto] items-center gap-2 border-t border-line px-1.5 py-2.5',
                    'max-md:grid-cols-[minmax(0,1fr)_auto_auto] max-md:[grid-template-areas:"name_total_remove"_"qty_qty_qty"]',
                    line.product.id === activeId && 'rounded-[10px] bg-brand-soft',
                  )}
                >
                  <div className="flex min-w-0 flex-col max-md:[grid-area:name]">
                    <strong className="wrap-break-word">{line.product.name}</strong>
                    <span className="text-xs text-muted">
                      {formatMoney(line.product.price)} {t('common.each')}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 max-md:[grid-area:qty]">
                    <button
                      type="button"
                      aria-label={t('pos.qtyMinus', { name: line.product.name })}
                      className="size-8.5 rounded-lg border border-line bg-white"
                      onClick={() => changeQty(line.product, line.quantity - 1)}
                    >
                      −
                    </button>
                    <input
                      aria-label={t('pos.qtyOf', { name: line.product.name })}
                      inputMode="numeric"
                      value={line.quantity}
                      onChange={(event) => {
                        if (event.target.value === '') return
                        const next = Number(event.target.value)
                        if (Number.isInteger(next)) changeQty(line.product, next)
                      }}
                      className="h-8.5 w-10.5 rounded-lg border border-line bg-white text-center tabular-nums"
                    />
                    <button
                      type="button"
                      aria-label={t('pos.qtyPlus', { name: line.product.name })}
                      disabled={line.quantity >= line.product.stock}
                      className="size-8.5 rounded-lg border border-line bg-white disabled:opacity-55"
                      onClick={() => changeQty(line.product, line.quantity + 1)}
                    >
                      +
                    </button>
                  </div>
                  <strong className="min-w-18 text-right tabular-nums max-md:[grid-area:total] max-md:justify-self-end">
                    {formatMoney(line.subtotal)}
                  </strong>
                  <button
                    type="button"
                    className="size-8.5 rounded-lg border border-line bg-white text-xl leading-none text-muted max-md:[grid-area:remove]"
                    aria-label={t('pos.qtyRemove', { name: line.product.name })}
                    onClick={() => removeFromCart(line.product.id)}
                  >
                    ×
                  </button>
                </div>
              ))
            )}
          </div>
          <footer className="flex flex-col gap-3 border-t border-line px-4 py-3.5">
            <p className="flex items-baseline justify-between">
              <span>{t('pos.total')}</span>
              <strong className="text-[32px] tracking-tight tabular-nums">{formatMoney(total)}</strong>
            </p>
            {confirmClear ? (
              <div className="flex items-center justify-between gap-2.5">
                <span>{t('pos.clearConfirm')}</span>
                <button
                  type="button"
                  className={btnGhost()}
                  onClick={() => {
                    clearCart()
                    setConfirmClear(false)
                    setActiveId(null)
                    focusScan()
                  }}
                >
                  {t('pos.clearYes')}
                </button>
                <button type="button" className={btnGhost()} onClick={() => setConfirmClear(false)}>
                  {t('common.no')}
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  data-kiosk-allow-focus
                  className={btnGhost()}
                  disabled={itemCount === 0}
                  onClick={startClear}
                >
                  {t('pos.clear')}
                </button>
                <button
                  type="button"
                  data-kiosk-allow-focus
                  className={btnPrimary('hidden min-h-13 flex-1 text-lg md:inline-flex')}
                  disabled={subscriptionExpired || (shiftOpen ? itemCount === 0 : false)}
                  onClick={startCharge}
                >
                  {subscriptionExpired
                    ? t('pos.subExpired')
                    : settings.cashShiftsEnabled && !shiftIsOpen
                      ? t('pos.openShift')
                      : t('pos.chargeAmount', { money: formatMoney(total) })}
                </button>
              </div>
            )}
          </footer>
        </aside>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-10 hidden items-center justify-between border-t border-line bg-card px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] max-md:flex">
        <strong className="text-2xl tabular-nums">{formatMoney(total)}</strong>
        <button
          type="button"
          data-kiosk-allow-focus
          className={btnPrimary('min-h-12 min-w-35')}
          disabled={subscriptionExpired || (shiftOpen ? itemCount === 0 : false)}
          onClick={startCharge}
        >
          {subscriptionExpired
            ? t('pos.expired')
            : settings.cashShiftsEnabled && !shiftIsOpen
              ? t('pos.openShift')
              : t('pos.charge')}
        </button>
      </div>

      {charging && !subscriptionExpired && (
        <ChargeDialog
          onClose={() => {
            setCharging(false)
            focusScan()
          }}
        />
      )}
      {draftBarcode != null && (
        <ProductForm
          title={t('pos.loadProduct')}
          submitLabel={t('pos.saveAndAdd')}
          categories={categories}
          initial={{
            barcode: draftBarcode,
            stock: settings.defaultStock,
            lowStockThreshold: settings.lowStockThreshold,
            category: settings.defaultCategory,
          }}
          onClose={() => {
            setDraftBarcode(null)
            focusScan()
          }}
          busy={busy}
          onSubmit={async (input) => {
            const result = await saveProduct(input)
            if (!result.ok) return result.error
            setDraftBarcode(null)
            setQuery('')
            const added = addToCart(result.product.id)
            setNotice(
              added.ok
                ? { tone: 'ok', text: `${added.name} × ${added.quantity}` }
                : {
                    tone: 'error',
                    text: t('pos.productSavedCartError', {
                      name: result.product.name,
                      error: added.error,
                    }),
                  },
            )
            if (added.ok) setActiveId(result.product.id)
            focusScan()
            return null
          }}
        />
      )}
    </div>
  )
}

function BarcodeIcon() {
  return (
    <svg
      className="pointer-events-none absolute top-1/2 left-3.5 size-5.5 -translate-y-1/2 text-muted"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        fill="currentColor"
        d="M2 5h2v14H2V5zm3 0h1v14H5V5zm3 0h2v14H8V5zm3 0h1v14h-1V5zm3 0h2v14h-2V5zm4 0h1v14h-1V5zm2 0h2v14h-2V5z"
      />
    </svg>
  )
}
