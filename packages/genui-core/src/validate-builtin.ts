import { resolveGenUiValue } from './expression.js'
import { chartSelectionKey, GEN_UI_CHART_TYPES, isPlainGenUiObject, type GenUiDiagnostic, type GenUiElement } from './gen-ui.js'

const canonical = (value: string) => value.toLowerCase().replace(/[\s_-]/g, '')
const charts = new Set(GEN_UI_CHART_TYPES.map(canonical))

/** Opt-in diagnostics for a complete document. Never discard partially generated elements. */
export function validateBuiltin({ type, props: p }: GenUiElement, path: string, state: Record<string, unknown>) {
  const issues: GenUiDiagnostic[] = []
  if (!p) return issues
  function warn(key: string, message: string, hint: string) {
    issues.push({ path: path + '.' + key, message, hint })
  }
  function bounds(min: string, max: string) {
    const a = p?.[min]
    const b = p?.[max]
    if (typeof a === 'number' && typeof b === 'number' && b > 0 && a > b) {
      warn(max, '上限低于下限', '请将 ' + max + ' 调整到不小于 ' + min + ' 的值')
    }
  }
  if (type === 'Input') bounds('minLength', 'maxLength')
  if (type === 'Checklist' || (type === 'Select' && p.multi === true)) bounds('minSelected', 'maxSelected')
  if (type !== 'Chart' && type !== 'Table') return issues

  const raw = resolveGenUiValue(type === 'Chart' ? p.data : p.rows, state)
  const rows = Array.isArray(raw) ? raw.filter(isPlainGenUiObject) : []
  const keys = new Set(rows.flatMap(row => Object.keys(row)))
  if (type === 'Chart') {
    const kind = resolveGenUiValue(p.chartType, state)
    if (typeof kind === 'string' && !charts.has(canonical(kind))) {
      warn('chartType', '不支持的图表类型', '可选类型包括 ' + GEN_UI_CHART_TYPES.join('、'))
    }
    if (p.selectionKey !== undefined && !chartSelectionKey(p.selectionKey)) {
      warn('selectionKey', '选择状态名无效', '请使用非保留变量名，例如 chosenQuarter')
    }
    const check = (field: string, key: unknown) => {
      if (typeof key !== 'string' || !key.trim() || (keys.size && !keys.has(key))) {
        warn(field, '无效的数据字段', '请提供数据中存在的字段名')
      }
    }
    for (const field of ['xKey', 'yKey', 'sizeKey']) {
      if (p[field] !== undefined) check(field, p[field])
    }
    if (Array.isArray(p.series)) {
      p.series.forEach((s, i) => check('series[' + i + '].key', isPlainGenUiObject(s) ? s.key : s))
    }
  } else {
    const size = resolveGenUiValue(p.pageSize, state)
    if (size != null && !((typeof size === 'string' || typeof size === 'number') && Number.isSafeInteger(Number(size)) && Number(size) > 0)) {
      warn('pageSize', '分页大小无效', '请填写正整数，或省略 pageSize 以显示全部记录')
    }
    const visible = Array.isArray(p.columns) && p.columns.length
      ? new Set(p.columns.map(c => isPlainGenUiObject(c) ? c.key : c))
      : keys
    const filter = resolveGenUiValue(p.filter, state)
    if (isPlainGenUiObject(filter)) {
      for (const field of Object.keys(filter)) {
        if (visible.size && !visible.has(field)) warn('filter.' + field, '筛选列不可见', '请将该字段加入 columns 或改用已有列')
      }
    } else if (filter != null) {
      warn('filter', '筛选条件应为对象', '按列名指定条件，例如 {"quarter":"{{chosenQuarter}}"}')
    }
  }
  return issues
}
