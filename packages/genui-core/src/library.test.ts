import { describe, expect, it } from 'vitest'
import { createGenUiLibrary, parseGenUiStream } from './index.js'

const library = createGenUiLibrary({
  Weather: {
    description: '查看某个城市的气温',
    props: {
      city: { type: 'string' },
      temperature: { type: 'number' },
      cloudy: { type: 'boolean', optional: true },
    },
  },
})

describe('component definitions', () => {
  it('keeps names, types and optional fields in both model descriptions', () => {
    for (const prompt of [library.inlinePrompt, library.toolDescription]) {
      expect(prompt).toContain('Weather({ city: string, temperature: number, cloudy?: boolean })')
      expect(prompt).toContain('查看某个城市的气温')
      expect(prompt).toContain('Stack(')
      expect(prompt).toContain('pageSize?: number')
    }
    expect(library.accepts('Weather', { city: '上海', temperature: 0, cloudy: false })).toBe(true)
    expect(library.accepts('Weather', { city: '上海', temperature: NaN })).toBe(false)
  })

  it('reports unknown components and invalid properties without rejecting valid siblings', () => {
    const { spec } = parseGenUiStream([
      '{"id":"a","type":"Weather","props":{"city":"成都","temperature":0}}',
      '{"id":"b","type":"Weather","props":{"temperature":"warm"}}',
      '{"id":"c","type":"Missing"}',
      '{"id":"d","type":"Text"}',
    ].join('\n'), { closed: true })
    expect(spec).not.toBeNull()
    if (spec) expect(library.validate(spec).map(d => d.path)).toEqual([
      'elements.b.props.city', 'elements.b.props.temperature', 'elements.c.type',
    ])
  })

  it('rejects ambiguous, reserved and malformed declarations early', () => {
    for (const type of ['Stack', 'constructor', ' toString', '__proto__', '', 'x'.repeat(81)]) {
      expect(() => createGenUiLibrary({ [type]: { description: 'bad', props: {} } })).toThrow()
    }
    expect(() => createGenUiLibrary({ Custom: { description: 'bad', props: {
      constructor: { type: 'string' },
    } } })).toThrow()
  })

  it('checks expressions against input defaults, computed values and missing children', () => {
    const { spec } = parseGenUiStream([
      '{"computed":{"forecast":"temp + 3"}}',
      '{"type":"Slider","props":{"id":"temp","defaultValue":15}}',
      '{"id":"weather","type":"Weather","props":{"city":"成都","temperature":"{{forecast}}"}}',
      '{"id":"group","type":"Stack","children":["weather","missing"]}',
    ].join('\n'), { closed: true })
    if (!spec) throw new Error('Expected a valid document')
    expect(library.validate(spec).map(d => d.path)).toEqual(['elements.group.children[1]'])
  })

  it('supports shallow array and object checks without coercing missing or null values', () => {
    const list = createGenUiLibrary({
      Data: { description: '数据', props: { rows: { type: 'array' }, labels: { type: 'object' } } },
    })
    expect(list.accepts('Data', { rows: [1], labels: {} })).toBe(true)
    expect(list.accepts('Data', { rows: {}, labels: [] })).toBe(false)
    expect(list.accepts('Data', { rows: [], labels: null })).toBe(false)
  })
})

it('describes linked selections in both prompts and repairs common data aliases without changing explicit values', () => {
  for (const prompt of [library.inlinePrompt, library.toolDescription]) {
    expect(prompt).toContain('selectionKey')
    expect(prompt).toContain('filter')
    expect(prompt).toContain('{{chosenQuarter}}')
  }
  const { spec } = parseGenUiStream([
    '{"id":"c","type":"Chart","props":{"kind":"line","rows":[{"x":1,"y":2}],"series":["y"]}}',
    '{"id":"t","type":"Table","props":{"data":"{{items}}"}}',
    '{"id":"a","type":"Table","props":{"rows":[],"data":[{"x":1}]}}',
  ].join('\n'), { closed: true })
  expect(spec?.elements.c?.props).toMatchObject({ chartType: 'line', data: [{ x: 1, y: 2 }], series: [{ key: 'y' }] })
  expect(spec?.elements.t?.props?.rows).toBe('{{items}}')
  expect(spec?.elements.a?.props?.rows).toEqual([])
})

it('locates invalid chart bindings, filter keys and inverted bounds while retaining valid content', () => {
  const { spec } = parseGenUiStream([
    '{"state":{"rows":[{"year":"一月","pages":0}]}}',
    '{"id":"c","type":"Chart","props":{"data":"{{rows}}","selectionKey":"constructor","xKey":"month","series":["page"]}}',
    '{"id":"t","type":"Table","props":{"rows":"{{rows}}","columns":["year"],"filter":{"pages":0},"pageSize":-1}}',
    '{"id":"f","type":"Input","props":{"minLength":4,"maxLength":1}}',
    '{"id":"r","type":"Select","props":{"multi":true,"minSelected":2,"maxSelected":1}}',
    '{"id":"ok","type":"Text","props":{"content":"正常内容"}}',
  ].join('\n'), { closed: true })
  if (!spec) throw new Error('Expected a usable document')
  const issues = library.validate(spec)
  expect(issues.map(d => d.path).sort()).toEqual([
    'elements.c.props.selectionKey', 'elements.c.props.xKey', 'elements.c.props.series[0].key',
    'elements.t.props.filter.pages', 'elements.t.props.pageSize', 'elements.f.props.maxLength',
    'elements.r.props.maxSelected',
  ].sort())
  expect(issues.every(d => d.hint)).toBe(true)
  expect(spec.elements.ok?.props?.content).toBe('正常内容')
})

it('defers field checks on empty data and accepts computed chart kinds, sparse columns and valid state keys', () => {
  const { spec } = parseGenUiStream([
    '{"state":{"view":"heatmap","n":3}}',
    '{"type":"Chart","props":{"selectionKey":"_selected","chartType":"{{view}}","xKey":"x","series":["y"],"data":[{"x":0},{"x":1,"y":0}]}}',
    '{"type":"Table","props":{"rows":[],"pageSize":"{{n}}","filter":{"year":"{{_selected}}"}}}',
  ].join('\n'), { closed: true })
  if (!spec) throw new Error('Expected a usable document')
  expect(library.validate(spec)).toEqual([])
})
