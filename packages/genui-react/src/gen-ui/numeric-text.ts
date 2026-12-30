// Percentages stay in display units for charts. A table can convert them to fractions for ordering.
const numeric = /^[+-]?(?:(?:\d{1,3}(?:,\d{3})+|\d{1,3}(?: \d{3})+|\d+)(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?(?: *%)?$/i

export function measurement(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value !== 'string') return null
  const text = value.trim().normalize('NFKC')
  if (!numeric.test(text)) return null
  const n = Number(text.replace(/[,% ]/g, ''))
  return Number.isFinite(n) ? n : null
}
