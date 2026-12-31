import { createRequire } from 'node:module'
import { resolve } from 'node:path'
const load = createRequire(resolve(process.env.OPENUI_DIR || 'dist/eval/openui', 'package.json'))
const { z } = load('zod/v4')
const { createElement: h } = load('react')

const { Renderer, defineComponent, createLibrary, createParser, reactive, useRenderNode } =
  load('@openuidev/react-lang')

const s = z.string(),
  n = z.number(),
  v = z.union([s, n])
const fields = {
  Chart: { chartType: s, xKey: s, yKey: s, data: z.array(z.object({ day: s, value: n })) },
  Metric: { label: s, value: v },
  Compare: { leftLabel: s, rightLabel: s, items: z.array(z.object({ aspect: s, left: v, right: v })) },
  Stepper: { steps: z.array(z.object({ title: s, content: s })) },
  Slider: { value: reactive(n), min: n, max: n, step: n },
  Button: { label: s, action: s, toolName: s, toolArgs: z.record(s, z.unknown()) },
}
const leaves = Object.entries(fields).map(([name, props]) =>
  defineComponent({
    name,
    props: z.object(props),
    component: ({ props }) => h('output', { 'data-kind': name }, JSON.stringify(props)),
  }),
)
const Panel = defineComponent({
  name: 'Panel',
  props: z.object({ items: z.array(z.union(leaves.map((c) => c.ref))), sharedScope: s.optional() }),
  component: ({ props }) => h('section', { 'data-scope': props.sharedScope }, useRenderNode()(props.items)),
})
const library = createLibrary({ components: [Panel, ...leaves], root: 'Panel' })
const parser = createParser(library.toJSONSchema(), library.root)
import { Window } from 'happy-dom'
const win = new Window({
  settings: {
    disableJavaScriptEvaluation: true,
    disableJavaScriptFileLoading: true,
    disableCSSFileLoading: true,
  },
})
Object.assign(globalThis, {
  window: win,
  document: win.document,
  HTMLElement: win.HTMLElement,
  IS_REACT_ACT_ENVIRONMENT: true,
})
const { act } = load('react'),
  { createRoot } = load('react-dom/client')
async function inspect(response, initialState) {
  const el = document.createElement('div')
  const issues = []
  const root = createRoot(el)
  try {
    await act(async () =>
      root.render(h(Renderer, { library, response, initialState, onError: (e) => issues.push(e) })),
    )
    const nodes = [...el.querySelectorAll('output')].map((o) => ({
      type: o.dataset.kind,
      props: JSON.parse(o.textContent),
    }))
    return { nodes, scope: el.querySelector('section')?.dataset.scope, issues }
  } finally {
    await act(async () => root.unmount())
  }
}
import { score } from '../score.mjs'
import { items } from './cases.mjs'
import { readFileSync, existsSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const equal = (v, n) => v === n || v === String(n)
const only = (nodes, name) => {
  const arr = nodes.filter((c) => c.type === name)
  return arr.length === 1 ? arr[0].props : undefined
}
async function check(t, source, r, view) {
  const { a, b, key, kind, label, x, y, titles, type } = t
  const get = (name) => only(view.nodes, name)
  const metric = get('Metric')
  const name = '$' + key
  const state = r.stateDeclarations || {}
  if (kind === 'tool') {
    const p = get('Button')
    return (
      p?.label === '查询' &&
      p.action === 'callTool' &&
      p.toolName === 'lookup' &&
      p.toolArgs?.id === a &&
      Object.keys(p.toolArgs).length === 1
    )
  }
  if (kind === 'comparison') {
    const p = get('Compare'),
      row = p?.items?.[0]
    return (
      p?.leftLabel === 'A' &&
      p.rightLabel === 'B' &&
      p.items?.length === 1 &&
      row?.aspect === label &&
      equal(row.left, a) &&
      equal(row.right, b)
    )
  }
  if (kind === 'guide') {
    const p = get('Stepper')
    return (
      p?.steps?.length === 3 &&
      titles.every((title, i) => {
        const { title: caption, content } = p.steps[i]
        return (
          caption === title &&
          typeof content === 'string' &&
          content.trim() &&
          (i < 2 || new RegExp('(?:^|[^0-9])' + a + '(?![0-9])').test(content))
        )
      })
    )
  }
  if (kind === 'shared' || kind === 'form') {
    if (kind === 'form') {
      const p = get('Slider')
      if (
        p?.value?.target !== name ||
        p.min !== 1 ||
        p.max !== 100 ||
        (p.step ?? 1) !== 1 ||
        state[name] !== a ||
        !equal(metric?.value, a * b)
      )
        return false
    } else if (view.scope !== t.scope || state[name] != null || !equal(metric?.value, 2 * a)) return false
    for (const q of kind === 'form' ? [1, a + 1, 100] : [0, 5, 10]) {
      const v = await inspect(source, { [name]: q })
      if (v.issues.flat().length || !equal(only(v.nodes, 'Metric')?.value, q * (kind === 'form' ? b : a)))
        return false
    }
    return true
  }
  const c = get('Chart')
  return (
    c?.chartType === (kind === 'dashboard' ? 'bar' : type) &&
    c.xKey === 'day' &&
    c.yKey === 'value' &&
    c.data?.length === 2 &&
    c.data[0]?.day === x &&
    c.data[0]?.value === a &&
    c.data[1]?.day === y &&
    c.data[1]?.value === b &&
    (kind === 'recovery' || (metric?.label === label + '合计' && equal(metric.value, a + b)))
  )
}
async function openScore(t, source) {
  const o = { parsed: false, valid: false, rendered: false, correct: false }
  try {
    const r = parser.parse(source)
    if (!r.root && !r.rootExpression) return { ...o, reason: 'no-root' }
    o.parsed = true
    const view = await inspect(source, t.kind === 'shared' ? { ['$' + t.key]: 2 } : {})
    o.rendered = view.nodes.length > 0
    const errors = [...r.meta.errors, ...view.issues.flat()]
    o.valid = !errors.length && !r.meta.incomplete && !r.meta.unresolved?.length
    o.correct = Boolean(o.valid && o.rendered && (await check(t, source, r, view)))
    if (!o.correct)
      o.reason =
        errors.map((e) => e.code).join(',') ||
        (!o.valid ? 'incomplete' : !o.rendered ? 'no-render' : 'business')
    return o
  } catch (e) {
    return { ...o, reason: String(e).slice(0, 140) }
  }
}
function reference(t) {
  const { kind, key, a, b, x, y, type, titles, label, scope } = t
  const call = (name, ...args) => name + '(' + args.map((v) => JSON.stringify(v)).join(',') + ')'
  const chart = call('Chart', kind === 'recovery' ? type : 'bar', 'day', 'value', [
    { day: x, value: a },
    { day: y, value: b },
  ])
  const parts = {
    dashboard: chart + ',' + call('Metric', label + '合计', a + b),
    comparison: call('Compare', 'A', 'B', [{ aspect: label, left: a, right: b }]),
    form: 'Slider($' + key + ',1,100,1),Metric("总价",$' + key + ' * ' + b + ')',
    shared: 'Metric("总价",$' + key + ' * ' + a + ')',
    tool: call('Button', '查询', 'callTool', 'lookup', { id: a }),
    guide: call(
      'Stepper',
      titles.map((title) => ({ title, content: '执行' + title + ' ' + a })),
    ),
    recovery: chart,
  }
  return (
    (kind === 'form' ? '$' + key + ' = ' + a + '\n' : '') +
    'root = Panel([' +
    parts[kind] +
    ']' +
    (kind === 'shared' ? ', "' + scope + '"' : '') +
    ')'
  )
}
for (const t of items) {
  const c = await openScore(t, reference(t))
  assert.ok(c.correct, t.id + ' ' + JSON.stringify(c))
  const other = items.find((k) => k.kind === t.kind && k.n !== t.n)
  assert.equal((await openScore(t, reference(other))).correct, false, t.id)
  if (t.kind === 'form' || t.kind === 'shared') {
    const fixed = reference(t).replace(
      '$' + t.key + ' * ' + (t.kind === 'form' ? t.b : t.a),
      String(t.kind === 'form' ? t.a * t.b : 2 * t.a),
    )
    assert.equal((await openScore(t, fixed)).correct, false, 'static ' + t.id)
  }
}
console.log('OpenUI control checks passed (14 references, 14 shuffled, 4 static)')
async function grade(t, row) {
  if (row.mode === 'gen') {
    const r = score(t, row.text)
    return {
      ...r,
      reason: r.correct
        ? ''
        : !r.parsed
          ? 'parse'
          : !r.valid
            ? 'validation'
            : !r.rendered
              ? 'no-render'
              : 'business',
    }
  }
  const src = row.text.trim().replace(/^```(?:openui(?:-lang)?)?\s*\n([\s\S]*?)\n```$/i, '$1')
  const result = await openScore(t, src)
  const candidate = src.replace(/^(\s*)Panel\(/m, '$1root = Panel(')
  const retry = !result.correct && candidate !== src ? await openScore(t, candidate) : result
  return {
    ...result,
    prefix: candidate !== src,
    afterReason: retry.reason,
    recovered: !result.correct && retry.correct,
    final: retry.correct,
  }
}
const dir = resolve(process.argv[2] || resolve(import.meta.dirname, 'samples'))
const rows = []
for (const file of ['qwen3b', 'qwen', 'smol']) {
  const f = resolve(dir, file + '.gguf.jsonl')
  if (!existsSync(f)) continue
  for (const line of readFileSync(f, 'utf8').trim().split('\n').filter(Boolean)) {
    const r = JSON.parse(line)
    const t = items.find((t) => t.id === r.id)
    assert(t && ['gen', 'open'].includes(r.mode) && r.model === file + '.gguf')
    assert(!rows.some((z) => z.id === r.id && z.mode === r.mode && z.model === r.model))
    rows.push({ ...r, ...(await grade(t, r)) })
  }
}
console.log(
  'model protocol n parsed valid rendered firstCorrect afterRepair prefix avgIn avgOut avgMs outcomes',
)
for (const file of ['qwen3b', 'qwen', 'smol']) {
  for (const mode of ['gen', 'open']) {
    const group = rows.filter((x) => x.model === file + '.gguf' && x.mode === mode)
    if (group.length === 0) continue
    const sum = (k) => group.reduce((s, r) => s + Number(r[k] ?? 0), 0)
    console.log(
      file,
      mode,
      group.length,
      ...['parsed', 'valid', 'rendered', 'correct', 'final', 'prefix'].map(sum),
      ...['input', 'output', 'ms'].map((k) => Math.round(sum(k) / group.length)),
      group.map((x) => (x.correct ? '+' : x.final ? 'r' : '-')).join(''),
    )
  }
}
assert.equal(rows.length, items.length * 6)
if (process.argv.includes('--save')) {
  writeFileSync(resolve('dist/paired-scores.json'), JSON.stringify(rows, null, 2))
}
await win.happyDOM.close()
