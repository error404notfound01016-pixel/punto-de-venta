import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useAuth } from './auth-context'
import {
  checkoutSale,
  deleteProduct,
  fetchProducts,
  fetchSales,
  restoreExampleProducts,
  upsertProduct,
  voidSale as voidSaleRequest,
} from './lib/api'
import { isSubscriptionExpired, SUBSCRIPTION_EXPIRED_SELL_MESSAGE } from './lib/entitlements'
import { roundMoney } from './lib/format'
import {
  applyOptimisticStock,
  buildPendingCheckout,
  createClientId,
  isNetworkError,
  loadPendingQueue,
  loadProductsCache,
  loadSalesCache,
  mergeSalesWithPending,
  pendingToSale,
  savePendingQueue,
  saveProductsCache,
  saveSalesCache,
  type PendingCheckout,
} from './lib/offline-queue'
import { adjustStock as adjustStockRequest } from './lib/stock-api'
import type { StockMovementKind } from './lib/stock'
import { loadCart, saveCart } from './lib/storage'
import { isSupabaseConfigured } from './lib/supabase'
import {
  StoreContext,
  type CartResult,
  type CheckoutResult,
  type PricedLine,
  type SaveResult,
  type StoreStatus,
  type StoreValue,
  type SyncPendingResult,
} from './store-context'
import type { CartLine, CheckoutInput, Product, ProductInput, Sale } from './types'

function clampCart(catalog: Product[], cart: CartLine[]): CartLine[] {
  return cart.flatMap((line) => {
    const product = catalog.find((item) => item.id === line.productId)
    if (!product || product.stock <= 0) return []
    return [{ productId: line.productId, quantity: Math.min(line.quantity, product.stock) }]
  })
}

function buildLines(products: Product[], cart: CartLine[]): PricedLine[] {
  return cart.flatMap((line) => {
    const product = products.find((item) => item.id === line.productId)
    if (!product) return []
    return [{ product, quantity: line.quantity, subtotal: roundMoney(product.price * line.quantity) }]
  })
}

function syncCartState(
  catalog: Product[],
  cart: CartLine[],
  setCart: (next: CartLine[]) => void,
  cartRef: { current: CartLine[] },
) {
  const next = clampCart(catalog, cart)
  const changed =
    next.length !== cart.length ||
    next.some(
      (line, index) => line.productId !== cart[index]?.productId || line.quantity !== cart[index]?.quantity,
    )
  if (!changed) return
  cartRef.current = next
  setCart(next)
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const { business, entitlements } = useAuth()
  const businessId = business?.id ?? null
  const subscriptionExpired = isSubscriptionExpired(
    entitlements?.status ?? 'expired',
    entitlements?.subscriptionEndsAt ?? null,
  )
  const [status, setStatus] = useState<StoreStatus>(() => (isSupabaseConfigured ? 'loading' : 'missing-config'))
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [isOffline, setIsOffline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine === false : false,
  )
  const [pendingQueue, setPendingQueue] = useState<PendingCheckout[]>(() => loadPendingQueue())
  const [syncingPending, setSyncingPending] = useState(false)
  const [products, setProducts] = useState<Product[]>([])
  const [serverSales, setServerSales] = useState<Sale[]>([])
  const [cart, setCart] = useState<CartLine[]>(loadCart)
  const productsRef = useRef(products)
  const cartRef = useRef(cart)
  const pendingRef = useRef(pendingQueue)
  const busyRef = useRef(false)
  const syncingRef = useRef(false)

  useEffect(() => {
    productsRef.current = products
  }, [products])

  useEffect(() => {
    cartRef.current = cart
    saveCart(cart)
  }, [cart])

  useEffect(() => {
    pendingRef.current = pendingQueue
    savePendingQueue(pendingQueue)
  }, [pendingQueue])

  const setQueue = useCallback((next: PendingCheckout[]) => {
    pendingRef.current = next
    setPendingQueue(next)
    savePendingQueue(next)
  }, [])

  const refresh = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setStatus('missing-config')
      setError(null)
      return
    }

    setStatus((current) => (current === 'ready' ? current : 'loading'))
    setError(null)
    try {
      const [nextProducts, nextSales] = await Promise.all([fetchProducts(), fetchSales()])
      productsRef.current = nextProducts
      setProducts(nextProducts)
      setServerSales(nextSales)
      saveProductsCache(nextProducts)
      saveSalesCache(nextSales)
      syncCartState(nextProducts, cartRef.current, setCart, cartRef)
      setIsOffline(false)
      setStatus('ready')
    } catch (err) {
      const cachedProducts = loadProductsCache()
      const cachedSales = loadSalesCache()
      if (cachedProducts) {
        productsRef.current = cachedProducts
        setProducts(cachedProducts)
        setServerSales(cachedSales ?? [])
        syncCartState(cachedProducts, cartRef.current, setCart, cartRef)
        setIsOffline(true)
        setError(null)
        setStatus('ready')
        return
      }
      const message = err instanceof Error ? err.message : 'No se pudo conectar con Supabase'
      setError(message)
      setStatus('error')
    }
  }, [])

  const syncPending = useCallback(async (): Promise<SyncPendingResult> => {
    if (syncingRef.current) {
      return { synced: 0, failed: 0, error: 'Ya hay una sincronización en curso' }
    }

    const queue = [...pendingRef.current]
    if (queue.length === 0) {
      if (typeof navigator !== 'undefined' && navigator.onLine) setIsOffline(false)
      return { synced: 0, failed: 0, error: null }
    }

    // No confiamos en navigator.onLine: a veces la API cae con Wi‑Fi “online”.
    // Probamos el RPC; si falla por red, seguimos en offline.
    syncingRef.current = true
    setSyncingPending(true)

    let synced = 0
    let failed = 0
    let lastError: string | null = null
    const remaining: PendingCheckout[] = []

    try {
      for (let index = 0; index < queue.length; index += 1) {
        const entry = queue[index]
        try {
          await checkoutSale(
            entry.items.map((item) => ({ productId: item.productId, quantity: item.quantity })),
            { ...entry.input, clientId: entry.clientId },
          )
          synced += 1
        } catch (err) {
          failed += 1
          lastError = err instanceof Error ? err.message : 'No se pudo sincronizar una venta'
          remaining.push({ ...entry, lastError })
          if (isNetworkError(err)) {
            remaining.push(...queue.slice(index + 1))
            setIsOffline(true)
            break
          }
          // Error de negocio: dejamos esta venta fallida y seguimos con las demás.
        }
      }

      setQueue(remaining)

      if (synced > 0 || remaining.length < queue.length) {
        try {
          const [nextProducts, nextSales] = await Promise.all([fetchProducts(), fetchSales()])
          productsRef.current = nextProducts
          setProducts(nextProducts)
          setServerSales(nextSales)
          saveProductsCache(nextProducts)
          saveSalesCache(nextSales)
          syncCartState(nextProducts, cartRef.current, setCart, cartRef)
          setIsOffline(false)
        } catch (err) {
          if (isNetworkError(err)) setIsOffline(true)
          else setIsOffline(false)
          if (!lastError) {
            lastError =
              err instanceof Error ? err.message : 'No se pudo actualizar después de sincronizar'
          }
        }
      }

      if (synced > 0 && remaining.length === 0) setIsOffline(false)

      return { synced, failed, error: lastError }
    } finally {
      syncingRef.current = false
      setSyncingPending(false)
    }
  }, [setQueue])

  useEffect(() => {
    void refresh()
  }, [refresh])

  useEffect(() => {
    const retryTimers: number[] = []
    const onOnline = () => {
      setIsOffline(false)
      // El evento online a veces dispara antes de que la red esté usable.
      void syncPending()
      retryTimers.push(window.setTimeout(() => void syncPending(), 1500))
      retryTimers.push(window.setTimeout(() => void syncPending(), 4000))
    }
    const onOffline = () => setIsOffline(true)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
      for (const timer of retryTimers) window.clearTimeout(timer)
    }
  }, [syncPending])

  useEffect(() => {
    if (status !== 'ready') return
    if (pendingRef.current.length === 0) return
    void syncPending()
  }, [status, syncPending])

  // Reintento periódico: navigator.onLine no siempre dispara "online" al volver Supabase.
  useEffect(() => {
    if (status !== 'ready') return
    if (pendingQueue.length === 0) return
    const intervalId = window.setInterval(() => {
      void syncPending()
    }, 10000)
    const soonId = window.setTimeout(() => {
      void syncPending()
    }, 2500)
    return () => {
      window.clearInterval(intervalId)
      window.clearTimeout(soonId)
    }
  }, [status, pendingQueue.length, syncPending])

  const lines = useMemo(() => buildLines(products, cart), [products, cart])
  const total = roundMoney(lines.reduce((sum, line) => sum + line.subtotal, 0))
  const itemCount = lines.reduce((sum, line) => sum + line.quantity, 0)
  const sales = useMemo(
    () => mergeSalesWithPending(serverSales, pendingQueue),
    [serverSales, pendingQueue],
  )

  const value = useMemo<StoreValue>(() => {
    const withBusy = async <T,>(action: () => Promise<T>): Promise<T> => {
      if (busyRef.current) throw new Error('Hay otra operación en curso')
      busyRef.current = true
      setBusy(true)
      try {
        return await action()
      } finally {
        busyRef.current = false
        setBusy(false)
      }
    }

    const enqueueOffline = (
      currentCart: CartLine[],
      input: CheckoutInput,
      clientId?: string,
    ): CheckoutResult => {
      if (subscriptionExpired) {
        return { ok: false, error: SUBSCRIPTION_EXPIRED_SELL_MESSAGE }
      }
      if (input.adminPin) {
        return {
          ok: false,
          error: 'Ese descuento necesita contraseña de admin: esperá a recuperar la conexión',
        }
      }

      const built = buildPendingCheckout(
        productsRef.current,
        currentCart,
        input,
        clientId ?? input.clientId ?? createClientId(),
      )
      if ('error' in built) return { ok: false, error: built.error }

      const nextProducts = applyOptimisticStock(productsRef.current, built.items)
      productsRef.current = nextProducts
      setProducts(nextProducts)
      saveProductsCache(nextProducts)

      const nextQueue = [...pendingRef.current, built]
      setQueue(nextQueue)

      cartRef.current = []
      setCart([])
      setIsOffline(true)

      return { ok: true, sale: pendingToSale(built) }
    }

    const addToCart = (productId: string): CartResult => {
      if (subscriptionExpired) return { ok: false, error: SUBSCRIPTION_EXPIRED_SELL_MESSAGE }
      const product = productsRef.current.find((item) => item.id === productId)
      if (!product) return { ok: false, error: 'Ese producto no está en el catálogo' }
      const current = cartRef.current.find((line) => line.productId === productId)?.quantity ?? 0
      if (product.stock <= 0) return { ok: false, error: `Sin stock de ${product.name}` }
      if (current + 1 > product.stock) {
        return { ok: false, error: `Solo hay ${product.stock} de ${product.name}` }
      }
      const quantity = current + 1
      const next =
        current === 0
          ? [...cartRef.current, { productId, quantity }]
          : cartRef.current.map((line) => (line.productId === productId ? { ...line, quantity } : line))
      cartRef.current = next
      setCart(next)
      return { ok: true, name: product.name, quantity }
    }

    const setQty = (productId: string, quantity: number): CartResult => {
      const product = productsRef.current.find((item) => item.id === productId)
      if (!product) return { ok: false, error: 'Ese producto no está en el catálogo' }
      const requested = Math.floor(quantity)
      if (requested > 0 && subscriptionExpired) {
        return { ok: false, error: SUBSCRIPTION_EXPIRED_SELL_MESSAGE }
      }
      if (requested <= 0) {
        cartRef.current = cartRef.current.filter((line) => line.productId !== productId)
        setCart(cartRef.current)
        return { ok: true, name: product.name, quantity: 0 }
      }
      if (product.stock <= 0) return { ok: false, error: `Sin stock de ${product.name}` }
      const nextQty = Math.min(requested, product.stock)
      const exists = cartRef.current.some((line) => line.productId === productId)
      cartRef.current = exists
        ? cartRef.current.map((line) => (line.productId === productId ? { ...line, quantity: nextQty } : line))
        : [...cartRef.current, { productId, quantity: nextQty }]
      setCart(cartRef.current)
      if (nextQty < requested) return { ok: false, error: `Solo hay ${product.stock} de ${product.name}` }
      return { ok: true, name: product.name, quantity: nextQty }
    }

    const removeFromCart = (productId: string) => {
      cartRef.current = cartRef.current.filter((line) => line.productId !== productId)
      setCart(cartRef.current)
    }

    const clearCart = () => {
      cartRef.current = []
      setCart([])
    }

    const saveProduct = async (input: ProductInput): Promise<SaveResult> => {
      try {
        const product = await withBusy(() => upsertProduct(input))
        productsRef.current = input.id
          ? productsRef.current.map((item) => (item.id === product.id ? product : item))
          : [...productsRef.current, product].sort((a, b) => a.name.localeCompare(b.name, 'es'))
        setProducts(productsRef.current)
        saveProductsCache(productsRef.current)
        syncCartState(productsRef.current, cartRef.current, setCart, cartRef)
        return { ok: true, product }
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'No se pudo guardar el producto' }
      }
    }

    const removeProduct = async (id: string): Promise<string | null> => {
      try {
        await withBusy(() => deleteProduct(id))
        productsRef.current = productsRef.current.filter((product) => product.id !== id)
        setProducts(productsRef.current)
        saveProductsCache(productsRef.current)
        syncCartState(productsRef.current, cartRef.current, setCart, cartRef)
        return null
      } catch (err) {
        return err instanceof Error ? err.message : 'No se pudo eliminar el producto'
      }
    }

    const restoreExamples = async (): Promise<string | null> => {
      try {
        if (!businessId) throw new Error('Tenés que iniciar sesión')
        const nextProducts = await withBusy(() => restoreExampleProducts(businessId))
        productsRef.current = nextProducts
        setProducts(nextProducts)
        saveProductsCache(nextProducts)
        syncCartState(nextProducts, cartRef.current, setCart, cartRef)
        return null
      } catch (err) {
        return err instanceof Error ? err.message : 'No se pudieron restaurar los productos'
      }
    }

    const checkout = async (input: CheckoutInput): Promise<CheckoutResult> => {
      if (subscriptionExpired) return { ok: false, error: SUBSCRIPTION_EXPIRED_SELL_MESSAGE }
      const currentCart = cartRef.current
      if (currentCart.length === 0) return { ok: false, error: 'El ticket está vacío' }

      const clientId = input.clientId ?? createClientId()
      const checkoutInput: CheckoutInput = { ...input, clientId }

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return enqueueOffline(currentCart, checkoutInput, clientId)
      }

      try {
        const sale = await withBusy(() =>
          checkoutSale(
            currentCart.map((line) => ({ productId: line.productId, quantity: line.quantity })),
            checkoutInput,
          ),
        )

        const [nextProducts, nextSales] = await Promise.all([fetchProducts(), fetchSales()])
        productsRef.current = nextProducts
        cartRef.current = []
        setProducts(nextProducts)
        setServerSales(nextSales)
        saveProductsCache(nextProducts)
        saveSalesCache(nextSales)
        setCart([])
        setIsOffline(false)
        return { ok: true, sale }
      } catch (err) {
        if (isNetworkError(err)) {
          // Misma clientId: si el servidor ya cobró, el reintento no duplica.
          return enqueueOffline(currentCart, checkoutInput, clientId)
        }
        return { ok: false, error: err instanceof Error ? err.message : 'No se pudo cobrar el ticket' }
      }
    }

    const voidSaleById = async (saleId: string, reason: string): Promise<string | null> => {
      const pending = pendingRef.current.find((item) => item.clientId === saleId)
      if (pending) {
        return 'Ese ticket todavía no se sincronizó. Esperá la conexión o descartalo desde la cola.'
      }
      try {
        await withBusy(() => voidSaleRequest(saleId, reason))
        const [nextProducts, nextSales] = await Promise.all([fetchProducts(), fetchSales()])
        productsRef.current = nextProducts
        setProducts(nextProducts)
        setServerSales(nextSales)
        saveProductsCache(nextProducts)
        saveSalesCache(nextSales)
        syncCartState(nextProducts, cartRef.current, setCart, cartRef)
        return null
      } catch (err) {
        return err instanceof Error ? err.message : 'No se pudo anular el ticket'
      }
    }

    const adjustStockById = async (input: {
      productId: string
      kind: StockMovementKind
      quantity: number
      reason?: string
    }) => {
      try {
        const movement = await withBusy(() => adjustStockRequest(input))
        const nextProducts = await fetchProducts()
        productsRef.current = nextProducts
        setProducts(nextProducts)
        saveProductsCache(nextProducts)
        syncCartState(nextProducts, cartRef.current, setCart, cartRef)
        return { ok: true as const, movement }
      } catch (err) {
        return {
          ok: false as const,
          error: err instanceof Error ? err.message : 'No se pudo ajustar el stock',
        }
      }
    }

    return {
      status,
      error,
      busy,
      isOffline,
      pendingCount: pendingQueue.length,
      syncingPending,
      products,
      sales,
      lines,
      total,
      itemCount,
      refresh,
      syncPending,
      addToCart,
      setQty,
      removeFromCart,
      clearCart,
      checkout,
      voidSale: voidSaleById,
      adjustStock: adjustStockById,
      saveProduct,
      removeProduct,
      restoreExamples,
    }
  }, [
    status,
    error,
    busy,
    isOffline,
    pendingQueue.length,
    syncingPending,
    products,
    sales,
    lines,
    total,
    itemCount,
    refresh,
    syncPending,
    setQueue,
    businessId,
    subscriptionExpired,
  ])

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}
