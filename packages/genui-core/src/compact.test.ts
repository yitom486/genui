import { expect, it } from 'vitest'
import {
  buildGenUiPrompt, createGenUiLibrary, createGenUiStreamParser, genUiExample, parseGenUiStream,
} from './index.js'

const opts = { format: 'compact', closed: true } as const
const text = '["Text",{"content":"你好"}]'
const library = createGenUiLibrary({ Book: { description: '书籍', props: { title: { type: 'string' } } } })

it('requires opt-in and preserves singleton IDs, diagnostics and object fallback', () => {
  const plain = '{"type":"Text","props":{"content":"你好"}}'
  expect(parseGenUiStream(text, { closed: true }).failed).toBe(true)
  const standard = parseGenUiStream(plain, { closed: true })
  expect(parseGenUiStream(text, opts)).toEqual(standard)
  expect(parseGenUiStream(plain, opts)).toEqual(standard)
})

it.each(['dashboard', 'comparison', 'form', 'guide'] as const)('preserves the %s example and streams through edits', intent => {
  for (const detail of ['full', 'brief'] as const) {
    const options = { intent, detail, format: 'compact' } as const
    const source = genUiExample(options)
    const plain = genUiExample({ intent, detail })
    expect(source.length).toBeLessThan(plain.length)
    expect(source.split('\n').some(line => line.startsWith('['))).toBe(true)
    const expected = parseGenUiStream(plain, { closed: true })
    expect(expected.spec).toBeTruthy()
    expect(library.validate(expected.spec!)).toEqual([])
    expect(parseGenUiStream(source, opts)).toEqual(expected)
    const parser = createGenUiStreamParser(options)
    for (let i = 0; i < source.length; i += 7) {
      expect(parser.push(source.slice(i, i + 7))).toEqual(parseGenUiStream(source.slice(0, i + 7), options))
    }
    expect(parser.finish()).toEqual(expected)
    expect(parser.update(text, { closed: true })).toEqual(parseGenUiStream(text, opts))
    const prompt = library.promptFor(options)
    expect(prompt).toContain(source)
    expect(prompt).toContain('Book(')
    if (detail === 'brief') expect(prompt.length).toBeLessThan(buildGenUiPrompt({ intent }).length / 2)
  }
})

it('keeps the brief instructions specific to each task', () => {
  expect(buildGenUiPrompt({ intent: 'dashboard', detail: 'brief' })).toContain('不填 value')
  expect(buildGenUiPrompt({ intent: 'form', detail: 'brief' })).toContain('属性 id')
  expect(buildGenUiPrompt({ intent: 'guide', detail: 'brief' })).not.toContain('滑块')
})

it('keeps state, conditions, IDs, references and custom props in a mixed stream', () => {
  const source = [
    '{"state":{"qty":3},"computed":{"n":"qty * 2"}}',
    '["Stack",{},"root",["a","b"]]',
    '["Book",{"title":"{{n}}册","visibleWhen":"qty>0"},"a"]',
    '{"type":"Metric","id":"b","props":{"value":"{{n}}"}}',
  ].join('\r\n')
  const parser = createGenUiStreamParser(opts)
  const preview = parser.push(source + '\r\n')
  expect(preview.spec?.elements.root.children).toEqual(['a','b'])
  expect(preview.spec?.elements.a.type).toBe('Book')
  const edit = source.replace('册', '本')
  expect(parser.update(edit, { closed: true })).toEqual(parseGenUiStream(edit, opts))
})

it.each(['[]', '["Text"]', '[null,{}]', '["Text",null]', '["Text",[], "a"]',
  '["Text",{},""]', '["Text",{},"__proto__"]', '["Text",{},"id",[1]]',
  '["Text",{},"a",[],42]', '[{"type":"Text"}]', '["Button",{"action":"callTool"}',
])('isolates invalid tuples on their source line: %s', bad => {
  const source = text + '\n' + bad + '\n' + text
  const parsed = parseGenUiStream(source, opts)
  expect(parsed.diagnostics.map(d => d.path)).toEqual(['line:2'])
  expect(parsed.appliedLines).toBe(2)
  expect(parseGenUiStream(bad, opts).spec).toBeNull()
})

it('retains truncation diagnostics and reject mode across incremental close', () => {
  const rows = Array.from({ length: 501 }, (_, i) => ({ n: i }))
  const row = JSON.stringify(['Table', { rows }, 'daily'])
  const parsed = parseGenUiStream(row, opts)
  expect(parsed.spec?.truncations?.[0]).toMatchObject({ originalCount: 501, path: 'elements.daily.props.rows' })
  const parser = createGenUiStreamParser({ format: 'compact', onTruncation: 'reject' })
  parser.push(text + '\n' + text + '\n')
  expect(parser.finish(row).failed).toBe(true)
})

it('does not silently change tool arguments or accept unknown prompt options', () => {
  expect(() => buildGenUiPrompt({ intent: 'guide', channel: 'tool', detail: 'brief' })).toThrow()
  expect(() => genUiExample({ intent: 'guide', channel: 'tool', format: 'compact' })).toThrow()
  expect(() => buildGenUiPrompt({ intent: 'guide', detail: 'bad' as never })).toThrow()
  expect(() => buildGenUiPrompt({ intent: 'guide', format: 'bad' as never })).toThrow()
})
