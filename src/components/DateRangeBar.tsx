import { useT } from '../i18n-context'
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

const PRESET_IDS: DateRangePreset[] = ['today', 'yesterday', '7d', '30d', 'month']

function presetLabelKey(id: DateRangePreset): string {
  switch (id) {
    case 'today':
      return 'common.today'
    case 'yesterday':
      return 'common.yesterday'
    case '7d':
      return 'reports.range7'
    case '30d':
      return 'reports.range30'
    case 'month':
      return 'reports.thisMonth'
  }
}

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
  const t = useT()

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
        {PRESET_IDS.map((id) => (
          <button
            key={id}
            type="button"
            className={chip(activePreset === id)}
            onClick={() => applyPreset(id)}
          >
            {t(presetLabelKey(id))}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex min-w-[140px] flex-1 flex-col gap-1 text-[13px] text-muted">
          {t('reports.from')}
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
          {t('reports.to')}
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
