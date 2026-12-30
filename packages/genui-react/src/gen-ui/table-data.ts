import { resolveGenUiValue } from '@yitom/genui-core/expression'
import { str } from './gen-ui-helpers.js'

type Row = Record<string, unknown>
type Column = { key: string, label: string, right: boolean, progress: boolean }
export type TableSort = { key: string, dir: 'asc' | 'desc' }

function isRow(value: unknown): value is Row {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function tableRows(raw: unknown, scope: Row): Row[] {
  const rows = resolveGenUiValue(raw, scope)
  if (!Array.isArray(rows)) return []
  const valid = rows.filter(isRow)
  // State (including tool output) is data. Only templates in the spec are expressions.
  if (typeof raw === 'string') return valid
  return valid.map(row => {
    const entries = Object.entries(row)
    if (!entries.some(([, v]) => typeof v === 'string' && v.includes('{{'))) return row
    return Object.fromEntries(entries.map(([key, value]) => [key, resolveGenUiValue(value, scope)]))
  })
}

export function tableColumns(raw: unknown, rows: Row[]): Column[] {
  const columns = Array.isArray(raw) && raw.length
    ? raw
    : Array.from(new Set(rows.flatMap(row => Object.keys(row))))
  const seen = new Set<string>()
  return columns.flatMap(col => {
    const key = typeof col === 'string' ? col : isRow(col) ? str(col.key) : ''
    if (!key || seen.has(key)) return []
    seen.add(key)
    return [{
      key, label: isRow(col) ? str(col.label, key) : key,
      right: isRow(col) && col.align === 'right',
      progress: isRow(col) && col.format === 'progress',
    }]
  })
}

export function cellText(row: Row, { key, progress }: Column) {
  const text = Object.hasOwn(row, key) ? str(row[key]).trim() : ''
  return progress && /^\d+(?:\.\d+)?$/.test(text) ? text + '%' : text
}

export function progressValue(text: string) {
  if (!/^\d+(?:\.\d+)?%$/.test(text)) return null
  const value = Number(text.slice(0, -1))
  return value <= 100 ? value : null
}

function normalize(value: string) {
  return value.normalize('NFKC').toLowerCase()
}

const numeric = /^[+-]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?%?$/i

function sortValue(text: string) {
  const raw = normalize(text)
  if (!numeric.test(raw)) return raw
  const n = Number(raw.replace(/[,%]/g, ''))
  if (!Number.isFinite(n)) return raw
  return raw.endsWith('%') ? n / 100 : n
}

export function visibleRows(rows: Row[], columns: Column[], search: string, sort: TableSort | null) {
  const query = normalize(search.trim())
  // Preserve a row's identity when sorting or filtering the same source.
  const indexed = rows.map((row, index) => ({ row, index }))
  const filtered = query
    ? indexed.filter(({ row }) => columns.some(col => normalize(cellText(row, col)).includes(query)))
    : indexed
  const column = columns.find(col => col.key === sort?.key)
  if (!sort || !column) return filtered
  const collator = new Intl.Collator('zh-CN', { numeric: true })
  const direction = sort.dir === 'asc' ? 1 : -1
  return filtered.map(item => ({ item, value: sortValue(cellText(item.row, column)) }))
    .sort(({ value: a }, { value: b }) => {
      if (a === '' || b === '') return Number(a === '') - Number(b === '')
      if (typeof a === 'number' && typeof b === 'number') return direction * (a - b)
      if (typeof a === 'number' || typeof b === 'number') return typeof a === 'number' ? -direction : direction
      return direction * collator.compare(a, b)
    })
    .map(({ item }) => item)
}
