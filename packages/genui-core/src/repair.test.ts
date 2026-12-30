import { expect, it } from 'vitest'
import { createGenUiLibrary, genUiExample, parseGenUiStream, repairGenUiSpec, type GenUiSpec } from './index.js'

const library = createGenUiLibrary({})
const chart = { type: 'Chart', props: {
  chartType: 'column', xKey: 'Day', series: [{ key: 'Pages', label: '页数' }],
  data: [{ day: '一' }, { day: '二', pages: 0 }],
} }
const sample: GenUiSpec = {
  root: 'main', elements: {
    main: { type: 'Grid', props: { columns: 'auto' }, children: ['metric', 'chart'] },
    metric: { type: 'Metric', props: { label: '合计', value: 0 } }, chart,
  },
}

it('repairs only affected branches and provides an idempotent audit trail', () => {
  const before = structuredClone(sample)
  const { spec, repairs } = repairGenUiSpec(sample)
  expect(sample).toEqual(before)
  expect(spec.elements.metric).toBe(sample.elements.metric)
  expect(spec.elements.chart?.props?.data).toBe(chart.props.data)
  expect(spec.elements.main?.props).toEqual({ columns: 3, spans: [1, 2] })
  expect(spec.elements.chart?.props?.series).toEqual([{ key: 'pages', label: '页数' }])
  expect(repairs.map(row => row.path)).toEqual([
    'elements.main.props.columns', 'elements.main.props.spans', 'elements.chart.props.chartType',
    'elements.chart.props.xKey', 'elements.chart.props.series[0].key',
  ])
  expect(repairs[2]).toMatchObject({ before: 'column', after: 'bar' })
  expect(library.validate(spec)).toEqual([])
  expect(repairGenUiSpec(spec).spec).toBe(spec)
  expect(repairGenUiSpec(spec).repairs).toEqual([])
})

it('leaves ambiguous, dynamic and unknown inputs, form actions and state untouched', () => {
  const spec: GenUiSpec = { ...sample, state: { items: chart.props.data }, computed: { size: '2' }, elements: {
    main: { type: 'Grid', props: { columns: '{{size}}' }, children: ['a', 'b', 'c'] },
    a: { type: 'Chart', props: { chartType: '{{kind}}', xKey: 'Day', data: [{ day: 1, DAY: 2 }] } },
    b: { type: 'Chart', props: { chartType: 'unrecognized', xKey: 'Day', data: '{{items}}' } },
    c: { type: 'Button', props: { action: 'callTool', toolArgs: chart.props } },
    d: { type: 'Custom', props: chart.props },
    e: { type: 'Chart', props: { chartType: 'bar', xKey: '{{X}}', data: [{ '{{x}}': 3 }] } },
  } }
  expect(repairGenUiSpec(spec).spec).toBe(spec)
  expect(library.validate(spec).length).toBeGreaterThan(0)
})

it('keeps explicit widths and sizes automatic grids to the number of metrics', () => {
  const grid = (children: string[], spans?: number[]) => repairGenUiSpec({
    ...sample, elements: {
      ...sample.elements, main: { type: 'Grid', props: { columns: 'auto', spans }, children },
    },
  }).spec.elements.main?.props
  expect(grid(['chart', 'metric'])).toEqual({ columns: 3, spans: [2, 1] })
  expect(grid(['chart', 'metric'], [1, 1])?.spans).toEqual([1, 1])
  expect(grid(Array(4).fill('metric'))?.columns).toBe(4)
  expect(grid(Array(6).fill('metric'))?.columns).toBe(3)
  expect(grid(['missing'])?.columns).toBe('auto')
})

it.each(['dashboard', 'comparison', 'guide', 'form'] as const)('preserves valid %s documents', intent => {
  const { spec } = parseGenUiStream(genUiExample({ intent }), { closed: true })
  if (!spec) throw new Error('Missing sample')
  expect(repairGenUiSpec(spec).spec).toBe(spec)
})
