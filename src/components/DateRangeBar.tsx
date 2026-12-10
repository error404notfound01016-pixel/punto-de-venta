import {
  normalizeDateRange,
  parseDateInput,
  presetDateRange,
  toDateInputValue,
  type DateRange,
  type DateRangePreset,
} from '../lib/date-range'
import { cn } from '../lib/cn'
import { chip, fieldInput } from '../lib/ui'

const PRESETS: { id: DateRangePreset; label: string }[] = [
  { id: 'today', label: 'Hoy' },
  { id: 'yesterday', label: 'Ayer' },
  { id: '7d', label: '7 días' },
  { id: '30d', label: '30 días' },
  { id: 'month', label: 'Este mes' },
]

type DateRangeBarProps = {
  value: DateRange
  onChange: (range: DateRange) => void
  activePreset?: DateRangePreset | null
  onPresetChange?: (preset: DateRangePreset | null) => void
}

export function DateRangeBar({
  value,
  onChange,
  activePreset = null,
  onPresetChange,
}: DateRangeBarProps) {
  const applyPreset = (preset: DateRangePreset) => {
    onPresetChange?.(preset)
    onChange(presetDateRange(preset))
  }

  const applyCustom = (fromRaw: string, toRaw: string) => {
    const from = parseDateInput(fromRaw)
    const to = parseDateInput(toRaw)
    if (!from || !to) return
    onPresetChange?.(null)
    onChange(normalizeDateRange(from, to))
  }

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-line bg-card px-3.5 py-3 shadow-panel">
      <div className="flex flex-wrap gap-2">
        {PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className={chip(activePreset === preset.id)}
            onClick={() => applyPreset(preset.id)}
          >
            {preset.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex min-w-[140px] flex-1 flex-col gap-1 text-[13px] text-muted">
          Desde
          <input
            type="date"
            value={toDateInputValue(value.from)}
            max={toDateInputValue(value.to)}
            onChange={(event) =>
              applyCustom(event.target.value, toDateInputValue(value.to))
            }
            className={cn(fieldInput(), 'py-2')}
          />
        </label>
        <label className="flex min-w-[140px] flex-1 flex-col gap-1 text-[13px] text-muted">
          Hasta
          <input
            type="date"
            value={toDateInputValue(value.to)}
            min={toDateInputValue(value.from)}
            onChange={(event) =>
              applyCustom(toDateInputValue(value.from), event.target.value)
            }
            className={cn(fieldInput(), 'py-2')}
          />
        </label>
      </div>
    </div>
  )
}
