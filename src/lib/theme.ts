export type ThemeColors = {
  ink: string
  muted: string
  paper: string
  card: string
  line: string
  brand: string
  brandDark: string
  brandSoft: string
  amber: string
  amberSoft: string
  danger: string
  dangerSoft: string
  cream: string
}

export type ThemeColorKey = keyof ThemeColors

export const THEME_FIELDS: { key: ThemeColorKey; label: string; hint: string }[] = [
  { key: 'brand', label: 'Principal', hint: 'Botones y acentos' },
  { key: 'brandDark', label: 'Principal oscuro', hint: 'Hover de botones' },
  { key: 'brandSoft', label: 'Principal suave', hint: 'Fondos destacados' },
  { key: 'paper', label: 'Fondo', hint: 'Fondo general de la app' },
  { key: 'card', label: 'Tarjetas', hint: 'Paneles y formularios' },
  { key: 'line', label: 'Bordes', hint: 'Líneas y separadores' },
  { key: 'ink', label: 'Texto', hint: 'Títulos y texto principal' },
  { key: 'muted', label: 'Texto secundario', hint: 'Ayudas y metadatos' },
  { key: 'cream', label: 'Texto del encabezado', hint: 'Letras sobre la barra superior' },
  { key: 'amber', label: 'Aviso', hint: 'Stock bajo y alertas' },
  { key: 'amberSoft', label: 'Aviso suave', hint: 'Fondo de avisos' },
  { key: 'danger', label: 'Error', hint: 'Mensajes y acciones destructivas' },
  { key: 'dangerSoft', label: 'Error suave', hint: 'Fondo de errores' },
]

export const DEFAULT_THEME: ThemeColors = {
  ink: '#0c1a1f',
  muted: '#5a6f78',
  paper: '#f4f8f9',
  card: '#ffffff',
  line: '#d5e0e4',
  brand: '#0d7377',
  brandDark: '#095456',
  brandSoft: '#d4f0f1',
  amber: '#b45309',
  amberSoft: '#fef3c7',
  danger: '#b91c1c',
  dangerSoft: '#fee2e2',
  cream: '#e8f4f5',
}

export const THEME_PRESETS: { id: string; label: string; theme: ThemeColors }[] = [
  { id: 'niva', label: 'Niva', theme: DEFAULT_THEME },
  {
    id: 'clasico',
    label: 'Clásico',
    theme: {
      ink: '#1c1915',
      muted: '#6f675c',
      paper: '#efeae1',
      card: '#fffdf9',
      line: '#e4dcd0',
      brand: '#0e6b52',
      brandDark: '#0a5340',
      brandSoft: '#e5f4ee',
      amber: '#8a5a12',
      amberSoft: '#fbf1dc',
      danger: '#9d2c2c',
      dangerSoft: '#fdecec',
      cream: '#f6f1e7',
    },
  },

  {
    id: 'oceano',
    label: 'Océano',
    theme: {
      ink: '#0f172a',
      muted: '#64748b',
      paper: '#eef2f7',
      card: '#ffffff',
      line: '#d8e0ea',
      brand: '#0369a1',
      brandDark: '#075985',
      brandSoft: '#e0f2fe',
      amber: '#b45309',
      amberSoft: '#fef3c7',
      danger: '#b91c1c',
      dangerSoft: '#fee2e2',
      cream: '#f8fafc',
    },
  },
  {
    id: 'graphite',
    label: 'Grafito',
    theme: {
      ink: '#111827',
      muted: '#6b7280',
      paper: '#f3f4f6',
      card: '#ffffff',
      line: '#e5e7eb',
      brand: '#374151',
      brandDark: '#1f2937',
      brandSoft: '#e5e7eb',
      amber: '#92400e',
      amberSoft: '#fef3c7',
      danger: '#991b1b',
      dangerSoft: '#fee2e2',
      cream: '#f9fafb',
    },
  },
  {
    id: 'vino',
    label: 'Vino',
    theme: {
      ink: '#1f1215',
      muted: '#7a5d63',
      paper: '#f6eee9',
      card: '#fffaf8',
      line: '#ead9d4',
      brand: '#9f1239',
      brandDark: '#881337',
      brandSoft: '#ffe4e6',
      amber: '#a16207',
      amberSoft: '#fef3c7',
      danger: '#b91c1c',
      dangerSoft: '#fee2e2',
      cream: '#fff1f2',
    },
  },
]

const HEX_RE = /^#[0-9a-fA-F]{6}$/

export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_RE.test(value)
}

export function normalizeHexColor(value: string): string | null {
  const trimmed = value.trim()
  if (HEX_RE.test(trimmed)) return trimmed.toLowerCase()
  if (/^[0-9a-fA-F]{6}$/.test(trimmed)) return `#${trimmed.toLowerCase()}`
  return null
}

export function normalizeTheme(raw: unknown): ThemeColors {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_THEME }
  const value = raw as Partial<ThemeColors>
  const next = { ...DEFAULT_THEME }
  for (const field of THEME_FIELDS) {
    const candidate = value[field.key]
    if (isHexColor(candidate)) next[field.key] = candidate.toLowerCase()
  }
  return next
}

export function themeToCssVars(theme: ThemeColors): Record<string, string> {
  return {
    '--color-ink': theme.ink,
    '--color-muted': theme.muted,
    '--color-paper': theme.paper,
    '--color-card': theme.card,
    '--color-line': theme.line,
    '--color-brand': theme.brand,
    '--color-brand-dark': theme.brandDark,
    '--color-brand-soft': theme.brandSoft,
    '--color-amber': theme.amber,
    '--color-amber-soft': theme.amberSoft,
    '--color-danger': theme.danger,
    '--color-danger-soft': theme.dangerSoft,
    '--color-cream': theme.cream,
  }
}

export function applyTheme(theme: ThemeColors) {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  for (const [key, value] of Object.entries(themeToCssVars(theme))) {
    root.style.setProperty(key, value)
  }
}

function clampByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)))
}

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  if (!isHexColor(hex)) return null
  return {
    r: Number.parseInt(hex.slice(1, 3), 16),
    g: Number.parseInt(hex.slice(3, 5), 16),
    b: Number.parseInt(hex.slice(5, 7), 16),
  }
}

function rgbToHex(r: number, g: number, b: number): string {
  return `#${[r, g, b]
    .map((channel) => clampByte(channel).toString(16).padStart(2, '0'))
    .join('')}`
}

function mixHex(base: string, target: string, amount: number): string {
  const a = hexToRgb(base)
  const b = hexToRgb(target)
  if (!a || !b) return base
  return rgbToHex(
    a.r + (b.r - a.r) * amount,
    a.g + (b.g - a.g) * amount,
    a.b + (b.b - a.b) * amount,
  )
}

/** Completa tonos oscuro/suave a partir del color principal. */
export function deriveBrandVariants(brand: string): Pick<ThemeColors, 'brandDark' | 'brandSoft'> {
  const safe = isHexColor(brand) ? brand.toLowerCase() : DEFAULT_THEME.brand
  return {
    brandDark: mixHex(safe, '#000000', 0.28),
    brandSoft: mixHex(safe, '#ffffff', 0.88),
  }
}

export function themesEqual(a: ThemeColors, b: ThemeColors): boolean {
  return THEME_FIELDS.every((field) => a[field.key] === b[field.key])
}
