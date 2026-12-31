import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { GenUiCard } from '../packages/genui-react/dist/index.js'
import {
  createGenUiLibrary, collectInitialGenUiState, evaluateGenUiComputedDetailed,
  evaluateGenUiCondition, resolveGenUiMetric, parseGenUiStream, repairGenUiSource, repairGenUiSpec,
} from '../packages/genui-core/dist/index.js'

const library = createGenUiLibrary({})
const equal = (actual, expected) => actual === expected || actual === String(expected)

function check(task, spec) {
  const { a, b, key, scope, label, x, y, kind } = task
  const initial = collectInitialGenUiState(spec)
  function read(patch) {
    const result = evaluateGenUiComputedDetailed(spec.computed, { ...initial, ...patch })
    if (result.diagnostics.length || library.validate(spec, result.scope).length) return
    const seen = new Set()
    // Preserve visible siblings of the same type. An extra wrong button or
    // total must not disappear behind the last, correct one.
    const components = new Map()
    function visit(id) {
      if (seen.has(id)) return
      seen.add(id)
      const el = spec.elements[id]
      const props = el?.props ?? {}
      if (!el || !evaluateGenUiCondition(el.visibleWhen ?? props.visibleWhen, result.scope)) return
      const entries = components.get(el.type) ?? []
      entries.push({ ...props, nodes: el.children, elementId: id })
      components.set(el.type, entries)
      el.children?.forEach(visit)
    }
    visit(spec.root)
    const get = name => {
      const matches = components.get(name)
      return matches?.length === 1 ? matches[0] : undefined
    }
    const metric = get('Metric')
    return { get, value: metric && resolveGenUiMetric(spec, metric.elementId, result.scope).value }
  }
  const current = read(kind === 'shared' ? { [key]: 2 } : {})
  if (!current) return false
  const { get } = current
  if (kind === 'form') {
    const slider = get('Slider')
    return slider?.id === key && slider.min === 1 && slider.max === 100 && (slider.step ?? 1) === 1 &&
      initial[key] === a && equal(current.value, a*b) &&
      [1, a+1, 100].every(qty => equal(read({ [key]: qty })?.value, qty*b))
  }
  if (kind === 'shared') return spec.sharedScope === scope && !Object.hasOwn(initial, key) &&
    equal(current.value, 2*a) && [0, 5, 10].every(qty => equal(read({ [key]: qty })?.value, qty*a))
  if (kind === 'tool') {
    const p = get('Button')
    return p?.action === 'callTool' && p.label === '查询' && p.toolName === 'lookup' &&
      p.toolArgs?.id === a && Object.keys(p.toolArgs).length === 1
  }
  if (kind === 'guide') {
    const p = get('Stepper')
    return p?.steps?.length === 3 && task.titles.every((title, i) => {
      const content = spec.elements[p.nodes?.[i]]?.props?.content ?? p.steps[i].content
      return p.steps[i]?.title === title && typeof content === 'string' && content.trim() &&
        (i < 2 || new RegExp('(?:^|[^0-9])' + a + '(?![0-9])').test(content))
    })
  }
  if (kind === 'comparison') {
    const p = get('Compare')
    const row = p?.items?.[0]
    return p?.leftLabel === 'A' && p.rightLabel === 'B' && p.items?.length === 1 &&
      row?.aspect === label && equal(row.left,a) && equal(row.right,b)
  }
  const chart = get('Chart')
  return chart?.chartType === (kind === 'dashboard' ? 'bar' : task.type) &&
    chart.xKey === 'day' && chart.yKey === 'value' && chart.data?.length === 2 &&
    chart.data[0]?.day === x && chart.data[0].value === a && chart.data[1]?.day === y &&
    chart.data[1].value === b && (kind === 'recovery' ||
      (get('Metric')?.label === label + '合计' && equal(current.value, a+b)))
}

export function score(task, text, { format = 'jsonl' } = {}) {
  const failed = { parsed: false, valid: false, rendered: false, correct: false, recovered: false, final: false }
  const source = text.trim().replace(/^```(?:gen-ui|jsonl?)\s*\n([\s\S]*?)\n```$/i, '$1')
  function readSpec(body) {
    const parsed = parseGenUiStream(body, { format, closed: true, onTruncation: 'reject' })
    if (!parsed.diagnostics.some(issue => issue.path.startsWith('line:'))) return parsed.spec
  }
  const raw = readSpec(source)
  let input = raw
  if (!input) {
    const candidate = repairGenUiSource(source, { format })
    if (candidate.repairs.length) input = readSpec(candidate.source)
  }
  if (!input) return failed
  function inspect(spec) {
    try {
      const initialState = task.kind === 'shared' ? { [task.key]: 2 } : {}
      const result = { id: task.id, kind: 'gen-ui', schemaVersion: 1, title: task.kind, spec }
      const state = { ...collectInitialGenUiState(spec), ...initialState }
      const { scope, diagnostics } = evaluateGenUiComputedDetailed(spec.computed, state)
      const valid = !diagnostics.length && !library.validate(spec, scope).length
      const html = renderToStaticMarkup(createElement(GenUiCard, { result, initialState, bare: true }))
      const rendered = html.includes('data-gen-ui-fields') && Boolean(html.replace(/<[^>]*>/g, '').trim())
      return { valid, rendered, correct: Boolean(valid && rendered && check(task, spec)) }
    } catch {
      return { valid: false, rendered: false, correct: false }
    }
  }
  const first = raw ? { parsed: true, ...inspect(raw) } : failed
  const { spec, repairs } = repairGenUiSpec(input)
  const final = !raw || repairs.length ? inspect(spec).correct : first.correct
  return { ...first, recovered: !first.correct && final, final }
}
