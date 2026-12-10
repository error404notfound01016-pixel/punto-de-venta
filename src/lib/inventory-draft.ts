const DRAFT_KEY = 'ventas.inventoryDraft'

export type InventoryDraftMap = Record<string, string>

export function loadInventoryDraft(): InventoryDraftMap {
  try {
    const raw = localStorage.getItem(DRAFT_KEY)
    if (raw == null) return {}
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const draft: InventoryDraftMap = {}
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === 'string' && /^\d*$/.test(value)) draft[key] = value
    }
    return draft
  } catch {
    return {}
  }
}

export function saveInventoryDraft(draft: InventoryDraftMap) {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft))
  } catch {
    // ignore
  }
}

export function clearInventoryDraft() {
  try {
    localStorage.removeItem(DRAFT_KEY)
  } catch {
    // ignore
  }
}
