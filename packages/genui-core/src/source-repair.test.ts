import { expect, it } from 'vitest'
import { parseGenUiStream, repairGenUiSource } from './index.js'

it('recovers only closed compact display props and keeps prefixes and actions untouched', () => {
  const line = '["Metric",{"label":"总量","value":39}'
  const options = { format: 'compact' } as const
  const next = repairGenUiSource(line, options)
  expect(next.source).toBe(line + ']')
  expect(next.repairs).toMatchObject([{ after: ']', path: 'line:1' }])
  const arrayLast = '["Chart",{"data":[{"n":1}]}'
  expect(repairGenUiSource(arrayLast, options).source).toBe(arrayLast + ']')
  const swapped = '["Slider",{"id":"qty7","defaultValue":31}]\n["Metric",{"value":"{{qty7 * 56}}"]}'
  const fixed = repairGenUiSource(swapped, options)
  expect(fixed.source).toBe(swapped.slice(0, -2) + '}]')
  expect(fixed.repairs).toMatchObject([{ path: 'line:2', before: ']}', after: '}]' }])
  expect(repairGenUiSource(line).source).toBe(line)
  expect(repairGenUiSource(next.source, options).repairs).toEqual([])
  for (const raw of [
    '["Button",{"label":"工具","action":"callTool"]}', '["Text",{"content":"x",]}',
    '["Button",{"label":"工具","action":"callTool"}', '["Metric",{"value":39',
    '["Metric",{"value":1},"el_2"]\n' + line, '["Text",bad]\n' + line,
  ]) expect(repairGenUiSource(raw, options)).toEqual({ source: raw, repairs: [] })
})

const broken = '{"type":"Compare","props":{"leftLabel":"A","rightLabel":"B","items":[{"aspect":"订单数","left":13,"right":26}]}'

it('recovers the single missing outer brace without changing the original parser contract', () => {
  expect(parseGenUiStream(broken, { closed: true }).failed).toBe(true)
  const fixed = repairGenUiSource(broken)
  expect(fixed.source).toBe(broken + '}')
  expect(fixed.repairs).toEqual([expect.objectContaining({ path: 'line:1', before: '', after: '}' })])
  expect(repairGenUiSource(fixed.source).repairs).toEqual([])
  expect(parseGenUiStream(fixed.source, { closed: true }).spec).not.toBeNull()
})

it('removes only a single excess closing brace from an otherwise complete display row', () => {
  const original = broken + '}'
  const raw = original + '}  \r\n'
  const repaired = repairGenUiSource(raw)
  expect(repaired.source).toBe(original + '  \r\n')
  expect(repaired.repairs).toMatchObject([{ path: 'line:1', before: '}', after: '' }])
  for (const unsafe of [original + '}}', '{"type":"Button","props":{"action":"submit"}}}', '{"state":{"x":1}}}']) {
    expect(repairGenUiSource(unsafe)).toEqual({ source: unsafe, repairs: [] })
  }
})

it('preserves earlier records and whitespace in a complete JSONL body', () => {
  const first = '{"type":"Text","props":{"content":"{标题}"}}\r\n'
  const result = repairGenUiSource(first + broken + '  \r\n')
  expect(result.source).toBe(first + broken + '}  \r\n')
  expect(result.repairs[0].path).toBe('line:2')
})

it.each([
  broken.slice(0, -1), broken + ',', broken + '}',
  '{"type":"Button","props":{"action":"callTool","toolName":"lookup"}',
  '{"type":"Custom","props":{}', '{"state":{"qty":2}',
  '{"type":"Metric","props":{"value":12', '{"type":"Text","props":{"content":"a}',
  '{"type":"Grid","children":[\n' + broken,
  broken + '\n{"type":"Text","props":{}}',
  '{"type":"Metric","props":{},"children":[{"type":"Button"}]',
])('never guesses missing data or enables actions in %s', source => {
  expect(repairGenUiSource(source)).toEqual({ source, repairs: [] })
})
