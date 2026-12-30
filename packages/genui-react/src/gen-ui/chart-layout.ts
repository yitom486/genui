/** A missing observation breaks a line. A measured zero stays on the baseline. */
export function measurement(value: unknown): number | null {
  const raw = typeof value === 'string' ? value.replace(/[,%\s]/g, '') : value
  const n = typeof raw === 'string' && raw ? Number(raw) : raw
  return typeof n === 'number' && Number.isFinite(n) ? n : null
}

export function chartScale(values: Array<number | null>) {
  let low = 0
  let high = 0
  for (const v of values) {
    if (v === null) continue
    low = Math.min(low, v)
    high = Math.max(high, v)
  }
  if (low === high) high = 1
  // Normalize first so even values near the limits of Number have a finite span.
  const factor = 10 ** Math.max(-323, Math.floor(Math.log10(Math.max(-low, high))))
  const target = (high / factor - low / factor) / 4
  const step = [0.25, 0.5, 1, 2, 2.5, 5].find(s => s >= target) ?? 5
  const start = Math.floor(low / factor / step)
  const end = Math.ceil(high / factor / step)
  const marks = Array.from({ length: end - start + 1 }, (_, i) => (start + i) * step * factor)
  const ticks = Array.from(new Set(marks.map(n => Number(n.toPrecision(12))).filter(Number.isFinite)))
  return { ticks, fraction: (n: number) => (n / factor / step - start) / (end - start) }
}

export function tickLabel(n: number): string {
  if (n === 0) return '0'
  const abs = Math.abs(n)
  if (abs >= 1e10 || abs < 0.0001) return n.toExponential().replace('e+', 'e')
  if (abs >= 1e6) return Number((n / 1e6).toPrecision(6)) + 'M'
  if (abs >= 1e4) return Number((n / 1e3).toPrecision(6)) + 'k'
  return String(n)
}

function compactDates(labels: string[]) {
  const prefix = labels[0]?.match(/^(\d{4})(年|-|\/)/)?.[0]
  return prefix && labels.every(label => label.startsWith(prefix))
    ? labels.map(label => label.slice(prefix.length))
    : labels
}

// Use an SSR-safe width estimate for 11px text. Full labels remain in the readout.
function labelWidth(label: string) {
  return Array.from(label).reduce((w, ch) => w + (ch.charCodeAt(0) > 127 ? 12 : 7), 0)
}

function shorten(label: string, budget: number) {
  if (labelWidth(label) <= budget) return label
  const chars = Array.from(label)
  let side = 1
  while (side < chars.length / 2 && labelWidth(chars.slice(0, side + 1).join('') + '…' + chars.slice(-side - 1).join('')) <= budget) side++
  return chars.slice(0, side).join('') + '…' + chars.slice(-side).join('')
}

export function axisLabels(labels: string[], center: (index: number) => number, left: number, right: number) {
  const available = right - left
  const budget = Math.max(36, Math.min(105, (available - 12) / Math.min(labels.length, 2)))
  const items = compactDates(labels).map((raw, index) => {
    const text = shorten(raw, budget)
    const half = labelWidth(text) / 2
    return { text, index, half, x: Math.min(right - half, Math.max(left + half, center(index))) }
  })
  // Try evenly spaced subsets from dense to sparse, reserving both endpoints.
  for (let count = Math.min(items.length, Math.floor(available / 15)); count >= 2; count--) {
    const shown = Array.from({ length: count }, (_, i) => items[Math.round(i * (items.length - 1) / (count - 1))]!)
    if (shown.every((item, i) => !i || item.x - item.half >= shown[i - 1]!.x + shown[i - 1]!.half + 8)) return shown
  }
  return items.slice(-1)
}

export function lineRuns(values: Array<number | null>) {
  const runs: { index: number, value: number }[][] = []
  values.forEach((value, index) => {
    if (value === null) return
    if (!index || values[index - 1] === null) runs.push([])
    runs[runs.length - 1]!.push({ index, value })
  })
  return runs
}
