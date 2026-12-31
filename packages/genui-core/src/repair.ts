import { parseCompactRow } from './compact.js'
import { isPlainGenUiObject, type GenUiElement, type GenUiSpec, type GenUiStreamFormat } from './gen-ui.js'

export interface GenUiRepair {
  path: string
  before: string | undefined
  after: string | number | number[]
  reason: string
}

const displayTypes = new Set(['Text', 'Compare', 'Metric', 'Chart', 'Table'])

/** Only call after the transport closes. Never synthesize a value or close a container or action. */
export function repairGenUiSource(source: string, { format }: { format?: GenUiStreamFormat } = {}): { source: string; repairs: GenUiRepair[] } {
  const unchanged = { source, repairs: [] }
  const body = source.trimEnd()
  if (!body.endsWith('}')) return unchanged
  const lines = body.split('\n')
  const last = lines.pop()!
  try {
    const tuple = format === 'compact' && last.trimStart().startsWith('[')
    let before = ''
    let after = tuple ? ']' : '}'
    let row: unknown
    if (tuple) row = parseCompactRow(last + after)
    else {
      try {
        row = JSON.parse(last + after)
      } catch {
        // Delete one unmatched final delimiter only if the remaining row
        // is already complete JSON and passes the same display-only checks.
        row = JSON.parse(last.slice(0, -1))
        before = '}'
        after = ''
      }
    }
    // A final array-valued prop also ends in ]}. Prefer appending ] if that already works.
    if (tuple && !row && last.endsWith(']}')) {
      before = ']}'
      after = '}]'
      row = parseCompactRow(last.slice(0, -2) + after)
    }
    if (!isPlainGenUiObject(row) || typeof row.type !== 'string' || !displayTypes.has(row.type)
      || !isPlainGenUiObject(row.props) || Object.keys(row).some(k => k !== 'type' && k !== 'props' && k !== 'id')) {
      return unchanged
    }
    // Exclude nested fragments, earlier malformed rows and replacements of existing IDs.
    for (const line of lines) {
      if (!line.trim()) continue
      if (row.id !== undefined) return unchanged
      const prior = format === 'compact' && line.trimStart().startsWith('[') ? parseCompactRow(line) : JSON.parse(line)
      if (!isPlainGenUiObject(prior) || prior.id === 'el_' + (lines.length + 1)) return unchanged
    }
    return {
      source: body.slice(0, body.length - before.length) + after + source.slice(body.length),
      repairs: [{
        path: 'line:' + (lines.length + 1), before, after,
        reason: !after ? '移除末行展示组件多余的右花括号'
          : before ? '调整末行展示组件的闭合括号顺序'
          : tuple ? '补齐末行展示组件最外层的右方括号' : '补齐末行展示组件最外层的右花括号',
      }],
    }
  } catch {
    return unchanged
  }
}

type RecordChange = (field: string, before: GenUiRepair['before'], after: GenUiRepair['after'], reason: string) => void

function arrangeGrid(element: GenUiElement, spec: GenUiSpec, record: RecordChange) {
  const props = element.props
  if (props?.columns !== 'auto' || !element.children?.length) return props
  const types = element.children.map(id => spec.elements[id]?.type)
  if (types.some(type => !type)) return props
  const pair = types.length === 2 && types.includes('Chart') && types.includes('Metric')
  const spans = pair && props.spans === undefined ? types.map(type => type === 'Chart' ? 2 : 1) : undefined
  let columns = Math.min(types.length, 2)
  if (spans) columns = 3
  else if (types.every(type => type === 'Metric')) {
    columns = [4, 3, 2].find(count => types.length % count === 0) ?? Math.min(3, types.length)
  }
  if (Array.isArray(props.spans)) {
    for (const width of props.spans) {
      if (Number.isInteger(width) && width > columns && width <= 4) columns = width
    }
  }
  record('columns', 'auto', columns, '按子项数量和类型安排网格')
  if (spans) record('spans', undefined, spans, '为主图分配两列，指标占一列')
  return spans ? { ...props, columns, spans } : { ...props, columns }
}

function repairChart(props: Record<string, unknown>, record: RecordChange) {
  let next = props
  const kind = props.chartType
  if (kind === 'column' || kind === 'doughnut') {
    const chartType = kind === 'column' ? 'bar' : 'donut'
    record('chartType', kind, chartType, '替换为内置图表名称')
    next = { ...next, chartType }
  }
  if (!Array.isArray(props.data)) return next
  // Keep exact matches even when a second column differs only by case.
  const keys = new Set(props.data.filter(isPlainGenUiObject).flatMap(row => Object.keys(row)))
  const unique = new Map<string, string | null>()
  for (const key of keys) {
    const folded = key.toLowerCase()
    unique.set(folded, unique.has(folded) ? null : key)
  }
  function match(path: string, raw: unknown) {
    if (typeof raw !== 'string' || !raw.trim() || keys.has(raw) || raw.includes('{{')) return
    const key = unique.get(raw.toLowerCase())
    if (!key || key.includes('{{')) return
    record(path, raw, key, '按数据中唯一匹配的列名修正大小写')
    return key
  }
  for (const name of ['xKey', 'yKey', 'sizeKey']) {
    const key = match(name, props[name])
    if (key) next = { ...next, [name]: key }
  }
  if (Array.isArray(props.series)) {
    const series = props.series
    let corrected: unknown[] | undefined
    series.forEach((item, i) => {
      if (!isPlainGenUiObject(item)) return
      const key = match('series[' + i + '].key', item.key)
      if (!key) return
      corrected ??= series.slice()
      corrected[i] = { ...item, key }
    })
    if (corrected) next = { ...next, series: corrected }
  }
  return next
}

/** Run on a normalized, complete spec. Never edit expressions, controls, actions or the original document. */
export function repairGenUiSpec(spec: GenUiSpec): { spec: GenUiSpec; repairs: GenUiRepair[] } {
  const repairs: GenUiRepair[] = []
  let elements = spec.elements
  for (const [id, element] of Object.entries(spec.elements)) {
    if (!element.props || (element.type !== 'Grid' && element.type !== 'Chart')) continue
    const record: RecordChange = (field, before, after, reason) => {
      repairs.push({ path: 'elements.' + id + '.props.' + field, before, after, reason })
    }
    const props = element.type === 'Grid'
      ? arrangeGrid(element, spec, record)
      : repairChart(element.props, record)
    if (props === element.props) continue
    if (elements === spec.elements) elements = { ...elements }
    elements[id] = { ...element, props }
  }
  return { spec: elements === spec.elements ? spec : { ...spec, elements }, repairs }
}
