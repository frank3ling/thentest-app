// Labels shown per table row (REQ-UI-072, PR-114): at most `max` in stored order; the label of an
// active filter is always among them, the rest is summarised as "+N".
export type LabelEntry = [key: string, value: string]

export interface VisibleLabels {
  shown: LabelEntry[]
  hidden: LabelEntry[]
}

export function visibleLabels(
  labels: Record<string, string> | null | undefined,
  activeKey = '',
  activeValue = '',
  max = 3,
): VisibleLabels {
  const entries = Object.entries(labels ?? {}) as LabelEntry[]
  if (entries.length <= max) return { shown: entries, hidden: [] }
  const active = activeKey ? entries.findIndex(([k, v]) => k === activeKey && (!activeValue || v === activeValue)) : -1
  if (active < max) return { shown: entries.slice(0, max), hidden: entries.slice(max) }
  // Promote the filtered label into the last visible slot, keep the others in stored order.
  const shown = [...entries.slice(0, max - 1), entries[active]]
  const hidden = entries.filter((_, i) => i >= max - 1 && i !== active)
  return { shown, hidden }
}

export function describeHidden(hidden: LabelEntry[]): string {
  return hidden.map(([k, v]) => (v ? `${k}:${v}` : k)).join(', ')
}

// A label clicked in a row becomes the filter value; if the value list does not contain it yet,
// it is added and the list sorted (PR-125). Returns the given list unchanged when it is there.
export function withLabelValue(values: string[], value: string): string[] {
  return values.includes(value) ? values : [...values, value].sort()
}
