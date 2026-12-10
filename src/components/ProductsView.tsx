import { useMemo, useState } from 'react'
import { AdjustStockDialog } from './AdjustStockDialog'
import { ProductForm } from './ProductForm'
import { productMatches } from '../lib/catalog'
import { formatMoney, isLowStock, stockLabel } from '../lib/format'
import { cn } from '../lib/cn'
import { mergeProductCategories } from '../lib/settings'
import { btnGhost, btnPrimary, chip, fieldInput, fieldLabel } from '../lib/ui'
import { useSettings } from '../settings-context'
import { useStore } from '../store-context'
import { useCanAccess } from '../use-can-access'
import type { Product } from '../types'

export function ProductsView() {
  const { products, saveProduct, removeProduct, restoreExamples, busy } = useStore()
  const { settings } = useSettings()
  const canAccess = useCanAccess()
  const canEdit = canAccess('productosEditar')
  const canStock = canAccess('stock')
  const [query, setQuery] = useState('')
  const [lowOnly, setLowOnly] = useState(false)
  const [editing, setEditing] = useState<Partial<Product> | null>(null)
  const [adjusting, setAdjusting] = useState<Product | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const categories = useMemo(
    () =>
      mergeProductCategories(
        products.map((product) => product.category),
        settings.suggestedCategories,
      ),
    [products, settings.suggestedCategories],
  )
  const lowCount = products.filter((product) => isLowStock(product)).length
  const visible = products
    .filter((product) => (lowOnly ? isLowStock(product) : true))
    .filter((product) => productMatches(product, query))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'))

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Productos</h1>
          <p className="max-w-[46ch] text-sm text-muted">
            {canEdit
              ? 'Precios y stock del mostrador. Usá ajustes para entradas y mermas con historial.'
              : 'Catálogo del mostrador (solo consulta).'}
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            className={btnPrimary()}
            disabled={busy}
            onClick={() =>
              setEditing({
                category: settings.defaultCategory,
                stock: settings.defaultStock,
                lowStockThreshold: settings.lowStockThreshold,
              })
            }
          >
            Nuevo producto
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <label className={fieldLabel('min-w-[180px] flex-1')}>
          Buscar
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Nombre o código"
            className={fieldInput()}
          />
        </label>
        <button
          type="button"
          aria-pressed={lowOnly}
          className={chip(lowOnly, 'h-11 rounded-xl px-3.5 font-bold')}
          onClick={() => setLowOnly((value) => !value)}
        >
          Stock bajo ({lowCount})
        </button>
      </div>

      {notice && (
        <p className="rounded-[10px] bg-danger-soft px-2.5 py-2 text-danger" role="alert">
          {notice}
        </p>
      )}

      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto">
        {visible.length === 0 ? (
          <p className="px-2 py-6 text-muted">No hay productos para mostrar.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {visible.map((product) => (
              <li key={product.id} className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (canEdit) setEditing(product)
                  }}
                  disabled={!canEdit}
                  className={cn(
                    'flex min-w-0 flex-1 items-center gap-2.5 rounded-2xl border border-line bg-card px-3.5 py-3 text-left',
                    canEdit &&
                      'hover:border-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
                    !canEdit && 'cursor-default',
                  )}
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <strong className="wrap-break-word">{product.name}</strong>
                    <small className="text-xs text-muted">
                      {product.barcode} · {product.category}
                    </small>
                  </span>
                  <span className="font-bold tabular-nums">{formatMoney(product.price)}</span>
                  <span
                    className={cn(
                      'rounded-full px-2 py-1 text-xs font-bold whitespace-nowrap',
                      isLowStock(product) ? 'bg-amber-soft text-amber' : 'bg-paper text-muted',
                    )}
                  >
                    {stockLabel(product.stock, product.lowStockThreshold)}
                  </span>
                </button>
                {canStock && (
                  <button
                    type="button"
                    className={btnGhost('shrink-0 self-stretch px-3')}
                    disabled={busy}
                    title="Ajustar stock"
                    onClick={() => setAdjusting(product)}
                  >
                    Ajustar
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {canEdit && settings.showRestoreExamples && (
          <button
            type="button"
            className="self-start px-1 text-brand underline disabled:opacity-55"
            disabled={busy}
            onClick={() => {
              const accepted = window.confirm(
                'Se actualizan los productos de ejemplo por código de barras. Las ventas guardadas no se borran.',
              )
              if (!accepted) return
              void restoreExamples().then((message) => setNotice(message))
            }}
          >
            Restaurar productos de ejemplo
          </button>
        )}
      </div>

      {editing && canEdit && (
        <ProductForm
          title={editing.id ? 'Editar producto' : 'Nuevo producto'}
          submitLabel="Guardar"
          categories={categories}
          initial={editing}
          busy={busy}
          onClose={() => setEditing(null)}
          onAdjustStock={
            canStock && editing.id
              ? () => {
                  const product = products.find((item) => item.id === editing.id)
                  if (!product) return
                  setEditing(null)
                  setAdjusting(product)
                }
              : undefined
          }
          onDelete={
            editing.id
              ? async () => {
                  const name = editing.name ?? 'este producto'
                  const accepted = window.confirm(
                    `¿Eliminar ${name}? Los tickets ya cobrados conservan el detalle.`,
                  )
                  if (!accepted || !editing.id) return
                  const message = await removeProduct(editing.id)
                  if (message) {
                    setNotice(message)
                    return
                  }
                  setEditing(null)
                }
              : undefined
          }
          onSubmit={async (input) => {
            const result = await saveProduct(input)
            if (!result.ok) return result.error
            setEditing(null)
            setNotice(null)
            return null
          }}
        />
      )}

      {adjusting && canStock && (
        <AdjustStockDialog product={adjusting} onClose={() => setAdjusting(null)} />
      )}
    </div>
  )
}
