import { expect, it } from 'vitest'
import {
  createGenUiLibrary, genUiExample, parseGenUiStream, resolveGenUiMetric, type GenUiSpec,
} from './index.js'

const library = createGenUiLibrary({})
const rows = [{ n: 13 }, { n: 26 }]
function sample(data: unknown, op = 'sum', props = {}): GenUiSpec {
  return { root: 'main', elements: {
    main: { type: 'Stack', children: ['days', 'total'] },
    days: { type: 'Chart', props: { chartType: 'bar', data } },
    total: { type: 'Metric', props: { aggregate: { source: 'days', op, key: 'n' }, ...props } },
  } }
}

it('computes from rows and flags a conflicting model total without rewriting it', () => {
  const spec = sample(rows, 'sum', { value: 53 })
  expect(library.validate(spec)).toEqual([expect.objectContaining({ path: 'elements.total.props.value' })])
  expect(resolveGenUiMetric(spec, 'total', {}).value).toBe(39)
  expect(spec.elements.total.props?.value).toBe(53)
  expect(library.validate(sample(rows, 'sum', { value: '39' }))).toEqual([])
})

it.each([['sum', 39], ['avg', 19.5], ['min', 13], ['max', 26], ['count', 2]] as const)(
  'aggregates %s over all input rows before display filtering', (op, expected) => {
    const spec = sample(rows, op)
    spec.elements.days = { type: 'Table', props: { rows: '{{orders}}', pageSize: 1 } }
    expect(resolveGenUiMetric(spec, 'total', { orders: rows })).toEqual({ value: expected, diagnostics: [] })
  })

it('distinguishes empty, zero, invalid and template values', () => {
  const read = (data: unknown, op = 'sum') => resolveGenUiMetric(sample(data, op), 'total', { a: 13 })
  expect(read([]).value).toBe(0)
  expect(read([], 'avg').value).toBeUndefined()
  expect(read([{ n: '{{a * 2}}' }, { n: -26 }]).value).toBe(0)
  for (const bad of [null, {}, { n: null }, { n: '13' }, { n: Infinity }, { n: '{{a / 0}}' }]) {
    expect(read([...rows, bad]).value).toBeUndefined()
  }
  expect(read(rows, 'typo').value).toBeUndefined()
  const spec = sample('{{orders}}')
  expect(resolveGenUiMetric(spec, 'total', { orders: [{ n: '{{2 + 3}}' }] }).value).toBeUndefined()
})

it('never reports truncated input as a complete total and accepts fresh data', () => {
  const data = Array.from({ length: 501 }, () => ({ n: 1 }))
  for (const input of [sample(data), { ...sample('{{orders}}'), state: { orders: data } }]) {
    const spec = parseGenUiStream(JSON.stringify(input), { closed: true }).spec!
    expect(resolveGenUiMetric(spec, 'total', spec.state ?? {}).value).toBeUndefined()
    expect(library.validate(spec).some(d => d.path === 'elements.total.props.aggregate')).toBe(true)
    if (spec.state) expect(resolveGenUiMetric(spec, 'total', { orders: rows }).value).toBe(39)
  }
})

it('teaches dashboard models to reference the chart instead of copying a total', () => {
  const spec = parseGenUiStream(genUiExample({ intent: 'dashboard' }), { closed: true }).spec!
  expect(spec.elements.total.props?.value).toBeUndefined()
  expect(resolveGenUiMetric(spec, 'total', {}).value).toBe(87)
})

it('rejects truncated nested state by identity, including when a new full array also has 500 rows', () => {
  const input = { ...sample('{{box.orders}}'), state: { box: { orders: Array(501).fill({ n: 1 }) } } }
  const spec = parseGenUiStream(JSON.stringify(input), { closed: true }).spec!
  expect(resolveGenUiMetric(spec, 'total', spec.state!).value).toBeUndefined()
  const fresh = { box: { orders: Array(500).fill({ n: 1 }) } }
  expect(resolveGenUiMetric(spec, 'total', fresh).value).toBe(500)
})
