import { propsPath } from './data-limits.js'
import { evaluateGenUiExprDetailed, resolveGenUiValue } from './expression.js'
import {
  FORBIDDEN_GEN_UI_KEYS, GEN_UI_MAX_ARRAY_ITEMS, getGenUiRowTruncation, isPlainGenUiObject,
  type GenUiDiagnostic, type GenUiSpec,
} from './gen-ui.js'

export type GenUiMetricAggregate =
  | { source: string; op: 'count' }
  | { source: string; key: string; op: 'sum' | 'avg' | 'min' | 'max' }

function numericCell(cell: unknown, inline: boolean, scope: Record<string, unknown>) {
  // Bindings inside the document are expressions. Rows from the host are opaque data.
  if (inline && typeof cell === 'string') {
    const binding = /^\{\{([^{}]+)\}\}$/.exec(cell.trim())
    if (!binding) return
    const result = evaluateGenUiExprDetailed(binding[1], scope)
    if (!result.ok) return
    cell = result.value
  }
  return typeof cell === 'number' && Number.isFinite(cell) ? cell : undefined
}

/** Resolve an explicit Metric aggregate from all input rows, independently of chart limits or pagination. */
export function resolveGenUiMetric(
  spec: GenUiSpec, id: string, scope: Record<string, unknown>, props = spec.elements[id]?.props ?? {},
): { value: unknown; diagnostics: GenUiDiagnostic[] } {
  const from = typeof props.valueFrom === 'string' ? props.valueFrom.trim() : ''
  const field = from && Object.hasOwn(scope, from) ? 'valueFrom' : 'value'
  const declared = resolveGenUiValue(field === 'valueFrom' ? scope[from] : props.value, scope)
  const config = props.aggregate
  if (config === undefined) return { value: declared, diagnostics: [] }

  const path = propsPath(id)
  function unavailable(reason: string) {
    return { value: undefined, diagnostics: [{ path: path + '.aggregate', message: '无法汇总，' + reason }] }
  }
  if (!isPlainGenUiObject(config)) return unavailable('汇总配置无效')
  const { source, op, key } = config
  if (typeof source !== 'string' || !Object.hasOwn(spec.elements, source)) return unavailable('找不到数据源')
  const el = spec.elements[source]
  const dataField = el.type === 'Chart' ? 'data' : el.type === 'Table' ? 'rows' : undefined
  if (!dataField) return unavailable('数据源须为 Chart 或 Table')
  const raw = el.props?.[dataField]
  const rows = resolveGenUiValue(raw, scope)
  if (!Array.isArray(rows)) return unavailable('缺少明细数组')
  if (rows.length > GEN_UI_MAX_ARRAY_ITEMS || getGenUiRowTruncation(spec, source, dataField, rows)) {
    return unavailable('明细超过上限或已截断')
  }
  for (const row of rows) if (!isPlainGenUiObject(row)) return unavailable('明细行格式无效')

  let value: number
  if (op === 'count') {
    value = rows.length
  } else {
    if (op !== 'sum' && op !== 'avg' && op !== 'min' && op !== 'max') return unavailable('汇总方式无效')
    if (typeof key !== 'string' || !key.trim() || FORBIDDEN_GEN_UI_KEYS.has(key)) return unavailable('缺少有效列名')
    if (!rows.length && op !== 'sum') return unavailable('没有明细')
    let total = 0
    for (const [index, row] of rows.entries()) {
      const n = Object.hasOwn(row, key) ? numericCell(row[key], Array.isArray(raw), scope) : undefined
      if (n === undefined) return unavailable('第 ' + (index + 1) + ' 行缺少有效数值')
      if (op === 'min') total = index ? Math.min(total, n) : n
      else if (op === 'max') total = index ? Math.max(total, n) : n
      else total += n
    }
    value = op === 'avg' ? total / rows.length : total
    if (!Number.isFinite(value)) return unavailable('结果超出数值范围')
  }

  const diagnostics: GenUiDiagnostic[] = []
  if ((props.value !== undefined || from) && declared !== value && declared !== String(value)) {
    diagnostics.push({ path: path + '.' + field, message: '指标与明细不一致，已按明细重新计算' })
  }
  return { value, diagnostics }
}
