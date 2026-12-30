import { resolveGenUiValue } from '@yitom/genui-core/expression'
import { measurement } from './numeric-text.js'
import { str } from './gen-ui-helpers.js'

type Row = Record<string, unknown>
type Column = { key: string, label: string, right: boolean, progress: boolean }
export type TableSort = { key: string, dir: 'asc' | 'desc' }

function isRow(value: unknown): value is Row {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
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

function sortValue(text: string) {
  const raw = normalize(text)
  const n = measurement(raw)
  if (n === null) return raw
  return raw.endsWith('%') ? n / 100 : n
}

type Criterion = [key: string, value: string | number | boolean]

export function tableFilter(raw: unknown, columns: Column[], scope: Row): Criterion[] {
  const filter = resolveGenUiValue(raw, scope)
  if (!isRow(filter)) return []
  const criteria: Criterion[] = []
  for (const { key } of columns) {
    if (!Object.hasOwn(filter, key)) continue
    // Bound records are already resolved. Only interpret templates in a literal filter.
    const value = typeof raw === 'string' ? filter[key] : resolveGenUiValue(filter[key], scope)
    if ((typeof value === 'string' && value !== '') || typeof value === 'boolean'
      || (typeof value === 'number' && Number.isFinite(value))) criteria.push([key, value])
  }
  return criteria
}

export function visibleRows(rows: Row[], columns: Column[], search: string, sort: TableSort | null, criteria: Criterion[] = []) {
  const query = normalize(search.trim())
  // Preserve a row's identity when sorting or filtering the same source.
  const indexed = rows.map((row, index) => ({ row, index }))
  const filtered = query || criteria.length
    ? indexed.filter(({ row }) => criteria.every(([key, value]) => Object.hasOwn(row, key) && row[key] === value)
      && (!query || columns.some(col => normalize(cellText(row, col)).includes(query))))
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
