import { readActionSteps } from './actions.js'
import { panelField } from './panel-content.js'
import { resolveGenUiValue } from './expression.js'
import { chartSelectionKey, GEN_UI_CHART_TYPES, isPlainGenUiObject, type GenUiDiagnostic, type GenUiElement } from './gen-ui.js'

const canonical = (value: string) => value.toLowerCase().replace(/[\s_-]/g, '')
const charts = new Set(GEN_UI_CHART_TYPES.map(canonical))

/** Opt-in diagnostics for a complete document. Never discard partially generated elements. */
export function validateBuiltin({ type, props: p, children }: GenUiElement, path: string, state: Record<string, unknown>) {
  const issues: GenUiDiagnostic[] = []
  if (!p) return issues
  if (type === 'Button' && Object.hasOwn(p, 'actions')) {
    const steps = readActionSteps(p, path + '.props.actions')
    if (!Array.isArray(steps)) issues.push(steps)
  }
  function warn(key: string, message: string, hint: string) {
    issues.push({ path: path + '.props.' + key, message, hint })
  }
  function bounds(min: string, max: string) {
    const a = p?.[min]
    const b = p?.[max]
    if (typeof a === 'number' && typeof b === 'number' && b > 0 && a > b) {
      warn(max, '上限低于下限', '请将 ' + max + ' 调整到不小于 ' + min + ' 的值')
    }
  }
  if (type === 'Grid') {
    const count = typeof p.columns === 'string' ? Number(p.columns) : p.columns
    const valid = typeof count === 'number' && Number.isInteger(count) && count >= 1 && count <= 4
    if (!valid && count !== undefined) warn('columns', '列数无效', '请填写 1 到 4 之间的整数')
    const columns = valid ? count : 2
    if (p.spans === undefined) return issues
    if (!Array.isArray(p.spans)) warn('spans', '列宽应为数组', '按子项顺序填写列宽，例如 [2,1]')
    else p.spans.forEach((span, i) => {
      if (typeof span !== 'number' || !Number.isInteger(span) || span < 1 || span > columns) {
        warn('spans[' + i + ']', '列宽超出网格范围', '请使用 1 到网格列数之间的整数')
      }
    })
  }
  const field = panelField(type)
  if (field && Array.isArray(p[field])) {
    const items = p[field]
    if ((type === 'Tabs' || children?.length) && items.length !== (children?.length ?? 0)) {
      issues.push({ path: path + '.children', message: '面板与子项数量不匹配',
        hint: '请按 ' + field + ' 的顺序为每项提供一个子组件，多个组件可以放入 Stack' })
    }
    const ids = new Set<string>()
    items.forEach((item, i) => {
      const raw = isPlainGenUiObject(item) ? item.id : undefined
      const id = typeof raw === 'string' || typeof raw === 'number' ? String(raw) : String(i)
      if (ids.has(id)) warn(field + '[' + i + '].id', '面板标识重复', '为每个面板指定唯一且稳定的 id')
      ids.add(id)
    })
  }
  if (type === 'Metric' && p.sparkline != null) {
    const series = resolveGenUiValue(p.sparkline, state)
    if (series != null && (!Array.isArray(series)
      || series.slice(-64).filter(v => typeof v === 'number' && Number.isFinite(v)).length < 2)) {
      warn('sparkline', '趋势线缺少有效读数', '在最近 64 项中至少提供两个数值，缺失读数使用 null')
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
