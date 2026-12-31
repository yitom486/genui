import { expect, it } from 'vitest'
import {
  applyGenUiPatch, applyPresentGenUiPatch, buildGenUiPresentResult, createGenUiLibrary,
  createGenUiStreamParser, normalizeGenUiSpec, parseGenUiPatchEnvelope, parseGenUiStream, toInlinePresentGenUi,
} from './index.js'

const view = {
  root: 'alert',
  elements: { alert: { type: 'Text', visibleWhen: 'total > 0', props: { content: '异常' } } },
  computed: { total: 'sum(flags)' },
}
const flags = [...Array(500).fill(0), 1]
const warning = {
  code: 'ARRAY_TRUNCATED', path: 'state.flags', originalCount: 501, retainedCount: 500, limit: 500,
}

it('preserves text and field cap diagnostics across state patches and replay', () => {
  const text = 'a'.repeat(8001)
  const record = Object.fromEntries(Array.from({ length: 201 }, (_, i) => ['k'+i, i]))
  const state = { record, text }
  const source = JSON.stringify({ state }) + '\n{"id":"label","type":"Text"}'
  const issues = [
    { path: 'state.record', code: 'OBJECT_TRUNCATED', originalCount: 201, retainedCount: 200 },
    { path: 'state.text', code: 'TEXT_TRUNCATED', originalCount: 8001, retainedCount: 8000 },
  ]
  const result = parseGenUiStream(source, { closed: true })
  expect(result.diagnostics).toMatchObject(issues)
  if (!result.spec) throw Error('missing preview')
  expect(normalizeGenUiSpec(result.spec)).toMatchObject({ warnings: issues })
  expect(applyGenUiPatch(result.spec, { state: { record: {} } })).toMatchObject({ warnings: [issues[1]] })
  expect(parseGenUiStream(source, { closed: true, onTruncation: 'reject' })).toMatchObject({
    spec: null, failed: true, diagnostics: issues,
  })
})

it('never executes a truncated formula or silently drops the 33rd computed field', () => {
  const computed = { rate: '1' + ' '.repeat(1200) + '+ 2' }
  const expected = { code: 'EXPRESSION_LIMIT', path: 'computed.rate' }
  expect(normalizeGenUiSpec({ ...view, computed })).toMatchObject({ ok: false, diagnostics: [expected] })
  expect(applyGenUiPatch(view, { computed })).toMatchObject({ ok: false, diagnostics: [expected] })
  const source = JSON.stringify({ computed }) + '\n{"type":"Text"}\n'
  const parser = createGenUiStreamParser()
  expect(parser.push(source)).toMatchObject({ spec: null, diagnostics: [expected] })
  expect(parser.finish('{"computed":{"rate":"3"}}').spec?.computed?.rate).toBe('3')
  const large = Object.fromEntries(Array.from({ length: 33 }, (_, i) => ['k' + i, '1']))
  expect(normalizeGenUiSpec({ ...view, computed: large })).toMatchObject({
    ok: false, diagnostics: [{ code: 'EXPRESSION_LIMIT', path: 'computed' }],
  })
  expect(normalizeGenUiSpec({ type: 'Text', visibleWhen: computed.rate }).ok).toBe(false)
  const props = { visibleWhen: '1' + ' '.repeat(8000) + '== 0' }
  expect(normalizeGenUiSpec({ type: 'Text', props })).toMatchObject({
    ok: false, diagnostics: [{ code: 'EXPRESSION_LIMIT' }],
  })
})

it('validates computed fields and visibility against the initial scope', () => {
  const issues = createGenUiLibrary({}).validate({ ...view, computed: { total: '1 / n' }, state: { n: 0 } })
  expect(issues).toMatchObject([
    { path: 'computed.total', code: 'DIVISION_BY_ZERO' },
    { path: 'elements.alert.visibleWhen', code: 'MISSING_FIELD' },
  ])
})

it('reports the lost 501st flag before a partial sum can hide an alert', () => {
  const result = normalizeGenUiSpec({ ...view, state: { flags } })
  expect(result.ok).toBe(true)
  if (!result.ok) return
  expect(result.value.state?.flags).toHaveLength(500)
  expect(result.warnings).toMatchObject([warning])
  expect(createGenUiLibrary({}).validate(result.value)).toMatchObject([warning])
  expect(normalizeGenUiSpec(result.value, { onArrayTruncation: 'reject' })).toMatchObject({
    ok: false, diagnostics: [warning],
  })
})

const strict = { onArrayTruncation: 'reject' } as const
const rows = Array.from({ length: 600 }, (_, i) => ({ x: i }))
const chart = { type: 'Chart', props: { rows } }
const chartWarning = { ...warning, path: 'elements.plot.props.data', originalCount: 600 }

it('matches whole-document diagnostics across 96 combinations of chunks, edits and policies', () => {
  const state = JSON.stringify({ state: { flags } })
  const plot = JSON.stringify({ id: 'plot', ...chart })
  const fix = JSON.stringify({ state: { flags: [1] } })
  const sources = [
    [state, plot], [state, plot, fix], [state, '{bad}', plot],
    [plot, state, fix, JSON.stringify({ id: 'plot', type: 'Text', props: { content: '完成' } })],
  ]
  for (const lines of sources) {
    const source = lines.join('\n')
    for (const options of [{}, strict]) {
      const expected = parseGenUiStream(source, { ...options, closed: true })
      for (const size of [1, 2, 3, 7, 13, 32, 64, 127, 512, 1024, 4096, 8192]) {
        const parser = createGenUiStreamParser(options)
        for (let i = 0; i < source.length; i += size) parser.push(source.slice(i, i + size))
        expect(parser.finish()).toEqual(expected)
      }
    }
  }
})

it('does not mark an exact fit, even with the strict policy', () => {
  const data = { ...view, state: { flags: flags.slice(1) } }
  expect(normalizeGenUiSpec(data, strict)).toEqual({ ok: true, value: data })
})

it('preserves counts when a serialized document becomes the first row in a longer stream', () => {
  const input = normalizeGenUiSpec({ root: 'plot', elements: { plot: chart } })
  if (!input.ok) throw new Error(input.error)
  const source = JSON.stringify(input.value) + '\n{"state":{"x":3}}\n'
  expect(parseGenUiStream(source, { closed: true, ...strict })).toMatchObject({
    failed: true, diagnostics: [chartWarning],
  })
  expect(buildGenUiPresentResult({ title: '统计', ...input.value }, strict).ok).toBe(false)
})

it('reports panel arrays trimmed during inline content expansion', () => {
  const tabs = Array(501).fill({ label: 'A', content: 'B' })
  const input = { root: 'tabs', elements: { tabs: { type: 'Tabs', props: { tabs }, children: [] } } }
  expect(normalizeGenUiSpec(input, strict)).toMatchObject({
    ok: false, diagnostics: [{ ...warning, path: 'elements.tabs.props.tabs' }],
  })
})

it('discards warnings from failed inline edits and removed descendants', () => {
  const parser = createGenUiStreamParser()
  const row = (children: unknown[]) => JSON.stringify({ id: 'root', type: 'Stack', children }) + '\n'
  const plot = { id: 'plot', ...chart }
  expect(parser.push(row([plot, { type: 'constructor' }])).diagnostics.some(d => d.code)).toBe(false)
  expect(parser.push(row([plot])).spec?.truncations).toMatchObject([chartWarning])
  expect(parser.push(row([])).spec?.truncations).toBeUndefined()
  expect(parser.finish(JSON.stringify({ id: 'plot', type: 'Chart', props: { data: rows.slice(0, 500) } }))
    .spec?.truncations).toBeUndefined()
})

it('reports nested arrays with distinct paths and no raw values', () => {
  const result = normalizeGenUiSpec({ ...view, state: { 'a.b': flags, a: [{ b: flags }] } })
  expect(result).toMatchObject({ ok: true, warnings: [
    { ...warning, path: 'state["a.b"]' }, { ...warning, path: 'state.a[0].b' },
  ] })
})

it('preserves counts across stream snapshots and removes only superseded warnings', () => {
  const parser = createGenUiStreamParser()
  const source = JSON.stringify({ state: { flags } }) + '\n' + JSON.stringify({ id: 'plot', ...chart }) + '\n'
  const first = parser.push(source)
  expect(first.diagnostics).toMatchObject([chartWarning, warning])
  expect(toInlinePresentGenUi('card', first)?.spec.truncations).toEqual(first.diagnostics)
  const next = JSON.stringify({ op: 'state', patch: { flags: flags.slice(1) } }) + '\n'
  expect(parser.push(next).diagnostics).toMatchObject([chartWarning])
  const last = JSON.stringify({ id: 'plot', type: 'Chart', props: { data: rows.slice(0, 500) } })
  const end = parser.finish(last)
  expect(end.diagnostics).toEqual([])
  expect(end).toEqual(parseGenUiStream(source + next + last, { closed: true }))
  expect(first.diagnostics).toHaveLength(2)
  const reject = createGenUiStreamParser(strict)
  expect(reject.push(source).spec).toBeNull()
  expect(reject.finish()).toMatchObject({ failed: true, diagnostics: [chartWarning, warning] })
  expect(parseGenUiStream(JSON.stringify({ ...view, state: { flags } }), { ...strict, closed: true }))
    .toMatchObject({ failed: true, spec: null, diagnostics: [warning] })
})

it('keeps tool and serialized state patch warnings until the affected data is replaced', () => {
  const args = { title: '统计', root: 'plot', elements: { plot: chart } }
  expect(buildGenUiPresentResult(args, strict)).toMatchObject({ ok: false, diagnostics: [chartWarning] })
  const card = buildGenUiPresentResult(args)
  if (!card.ok) throw new Error(card.error)
  expect(card.warnings).toMatchObject([chartWarning])
  const env = parseGenUiPatchEnvelope({
    schemaVersion: 1, kind: 'gen-ui-patch', targetId: card.value.id, patch: { state: { flags } },
  })
  expect(env?.patch.state?.flags).toHaveLength(500)
  const patched = applyPresentGenUiPatch(card.value, JSON.parse(JSON.stringify(env)))
  if (!patched.ok) throw new Error(patched.error)
  expect(patched.warnings).toMatchObject([chartWarning, warning])
  expect(applyGenUiPatch(view, { state: { flags } }, strict)).toMatchObject({ ok: false, diagnostics: [warning] })
  expect(applyPresentGenUiPatch(card.value, env, strict)).toMatchObject({ ok: false, diagnostics: [chartWarning, warning] })
  const clean = applyGenUiPatch(patched.value.spec, {
    upsertElements: { plot: { type: 'Chart', props: { data: rows.slice(0, 500) } } }, state: { flags: [] },
  }, strict)
  expect(clean.ok).toBe(true)
  if (clean.ok) expect(clean.value.truncations).toBeUndefined()
})
