import { describe, expect, it, vi } from 'vitest'
import { createGenUiStreamParser, parseGenUiStream } from './index.js'

const first = '{"type":"Text","props":{"content":"你好"}}\n'
const lines = [
  '{"meta":{"title":"演示","sharedScope":"weather"}}',
  '{"state":{"x":2},"computed":{"y":"x * 2"}}',
  '{"id":"root","type":"Stack","children":["a","chart"]}',
  '{oops',
  '{"op":"computed","patch":{"y":null,"z":"x+1"}}',
  '{"id":"a","type":"Text","props":{"text":"{{z}}"}}',
  '{"id":"chart","type":"Chart","props":{"series":[{"label":"值"}]}}',
  '{"op":"remove","id":"a"}',
  '{"id":"missingType","op":"element"}',
  'bad JSON',
  '{"op":"state","patch":{"x":3}}',
]

describe('createGenUiStreamParser', () => {
  it.each([
    lines.join('\r\n'),
    first + '{"type":"SvgVisual","props":{\n"svg":"<svg>\n<text>{x}</text>\n</svg>"\n}}\n',
    '{"meta":{"root":"future"}}\n' + first + '{"id":"future","type":"Text"}\n',
    '{"type":"Grid","children":[{"type":"Text"}]}\n\n' + first + '{"op":"remove","id":"el_1"}\n',
    '{"spec":{"root":"r","elements":{"r":{"type":"Text"}}},"title":"hi"}\n' + first,
    '{"root":"r","elements":{"r":{"type":"Text"}}}\n' + first,
    first + '{"id":"broken","props":{"text":"unfinished\n' + first,
    '{"id":"a","type":"Stack","children":["a"]}\n{"id":"a","type":"Text"}\n',
  ])('matches the reference parser at each chunk boundary (%#)', (raw) => {
    const stream = createGenUiStreamParser({ defaultTitle: '预览' })
    let seen = ''
    for (const chunk of raw.match(/.{1,7}|\n|\r/g) ?? []) {
      seen += chunk
      const complete = seen.slice(0, seen.lastIndexOf('\n') + 1)
      expect(stream.push(chunk)).toEqual(parseGenUiStream(complete, { defaultTitle: '预览' }))
    }
    expect(stream.finish()).toEqual(parseGenUiStream(raw, { closed: true, defaultTitle: '预览' }))
  })

  it('reuses complete records, keeps the previous preview immutable and emits a final partial line', () => {
    const stream = createGenUiStreamParser()
    const early = stream.push(first)
    expect(stream.push('{"type":')).toBe(early)
    const spy = vi.spyOn(JSON, 'parse')
    let parsed: string[]
    try {
      stream.push('"Button"}\n')
      stream.push(first.replace('你好', '再见'))
      parsed = spy.mock.calls.map(([arg]) => arg)
    } finally {
      spy.mockRestore()
    }
    expect(parsed).not.toContain(first.trim())
    expect(early.spec?.root).toBe('el_1')
    expect(Object.keys(early.spec?.elements ?? {})).toEqual(['el_1'])
    const completed = stream.finish('{"type":"Badge"}')
    expect(completed.elementCount).toBe(5)
    expect(stream.finish()).toEqual(completed)
  })

  it('handles replace, retry and reset without carrying fields or diagnostics across documents', () => {
    const stream = createGenUiStreamParser()
    stream.update(lines.join('\n') + '\n')
    expect(stream.update(first)).toEqual(parseGenUiStream(first))
    const before = stream.update(first + '{"state":{"x":2}}\n')
    stream.push('{"state":{"x":5}}\n')
    expect(before.spec?.state).toEqual({ x: 2 })
    stream.reset()
    expect(stream.finish()).toMatchObject({ spec: null, failed: true, diagnostics: [] })
    expect(stream.update(first, { closed: true })).toEqual(parseGenUiStream(first, { closed: true }))
  })

  it('retains original line numbers and validates limits even across increments', () => {
    const stream = createGenUiStreamParser()
    stream.push(first + '\n{\n')
    stream.push(' "type":"Text"\n}\n')
    expect(stream.push('broken\n').diagnostics[0]?.path).toBe('line:6')
    const long = '{"type":"Text","props":{"content":"' + '界'.repeat(7800) + '"}}\n'
    stream.reset()
    stream.push(long.repeat(2))
    expect(stream.push(long).spec).toBeNull()
    expect(stream.finish().failed).toBe(true)
  })

  it('accepts envelopes after leading whitespace and beyond the multiline scan limit', () => {
    const stream = createGenUiStreamParser()
    const whitespace = '\n \r\n'
    stream.push(whitespace)
    const envelope = '{"spec":{"root":"r","elements":{"r":{"type":"Text"}}},"title":"hello"}\n'
    expect(stream.push(envelope)).toEqual(parseGenUiStream(whitespace + envelope))
    const large = '{"spec":{\n' + '\n'.repeat(402)
    stream.update(large)
    const final = large + '"elements":{"r":{"type":"Text"}},"root":"r"}}\n'
    expect(stream.update(final)).toEqual(parseGenUiStream(final))
  })

  it('holds the same result during incomplete multiline records and handles a rewritten tail', () => {
    const stream = createGenUiStreamParser()
    const initial = stream.push(first)
    expect(stream.push('{\n')).toBe(initial)
    expect(stream.push('"type":"Grid",\n')).toBe(initial)
    const replacement = first + '{"type":"Text","props":{"content":"rewritten"}}\n'
    expect(stream.update(replacement)).toEqual(parseGenUiStream(replacement))
  })

  it('does not carry synthetic roots or changes to children into older snapshots', () => {
    const stream = createGenUiStreamParser()
    const raw = '{"id":"root","type":"Stack","children":["a","b"]}\n{"id":"a","type":"Text"}\n'
    const firstView = stream.push(raw)
    const next = stream.push('{"op":"remove","id":"a"}\n')
    expect(firstView.spec?.elements.root.children).toEqual(['a', 'b'])
    expect(next.spec?.elements.root.children).toEqual(['b'])
    const explicit = '{"id":"__gen_ui_root","type":"Text"}\n'
    expect(stream.update(first + explicit)).toEqual(parseGenUiStream(first + explicit))
  })
})

it('reconciles only the pending tail after confirmed JSONL records', () => {
  const head = first + '{"id":"a","type":"Text","props":{"content":"A"}}\n'
  const stream = createGenUiStreamParser()
  const early = stream.push(head)
  const tail = '{"op":"remove","id":"a"}\n{"type":"Badge"}'
  const expected = parseGenUiStream(head + tail, { closed: true })
  const spy = vi.spyOn(JSON, 'parse')
  try {
    const result = stream.finish(tail)
    expect(spy.mock.calls.map(([input]) => input)).not.toContain(first.trim())
    expect(result).toEqual(expected)
  } finally {
    spy.mockRestore()
  }
  expect(early.spec?.elements.a).toBeDefined()
})

it('keeps the closing semantics of a single tree, rewritten input and unresolved roots', () => {
  for (const body of [
    first, first + first, first + first + '{"type":"Bad",\n',
    '{"meta":{"root":"absent"}}\n' + first + first,
    first + '{"type":"Grid",\n"children":[{"type":"Text"}]}\n',
  ]) {
    const stream = createGenUiStreamParser()
    stream.update(body)
    expect(stream.finish()).toEqual(parseGenUiStream(body, { closed: true }))
    stream.update(first + first)
    expect(stream.update(body, { closed: true })).toEqual(parseGenUiStream(body, { closed: true }))
  }
})

describe('replacing streamed subtrees', () => {
  const card = (content: string) => JSON.stringify({
    id: 'box', type: 'Card', children: [{ type: 'Stack', children: [{ type: 'Text', props: { content } }] }],
  }) + '\n'

  it('replaces nested rows in place and removes their generated descendants', () => {
    const stream = createGenUiStreamParser()
    const original = stream.push(card('旧'))
    const updated = stream.push(card('新'))
    expect(updated.spec?.root).toBe('box')
    expect(updated.elementCount).toBe(3)
    expect(updated.spec?.elements.box_c0_c0?.props?.content).toBe('新')
    expect(original.spec?.elements.box_c0_c0?.props?.content).toBe('旧')
    const removed = stream.finish('{"op":"remove","id":"box"}')
    expect(removed.spec).toBeNull()
    expect(removed.elementCount).toBe(0)
  })

  it('retains named, shared and independently emitted children only while needed', () => {
    const stream = createGenUiStreamParser()
    stream.push('{"id":"box","type":"Card","children":["book",{"id":"shared","type":"Text"},{"type":"Text"}]}\n')
    stream.push('{"id":"book","type":"Badge"}\n{"id":"other","type":"Card","children":["shared"]}\n')
    const current = stream.push('{"op":"remove","id":"box"}\n')
    expect(current.spec?.elements.shared).toBeDefined()
    expect(current.spec?.elements.book).toBeDefined()
    expect(current.spec?.elements.box_c2).toBeUndefined()
    const end = stream.finish('{"op":"remove","id":"other"}')
    expect(Object.keys(end.spec!.elements)).toEqual(['book'])
  })

  it('keeps referenced inline children when a replacement refers to them by id', () => {
    const stream = createGenUiStreamParser()
    stream.push(card('留存'))
    const moved = stream.push('{"elements":{"box":{"type":"Grid","children":["box_c0_c0"]}}}\n')
    expect(moved.spec?.elements.box_c0).toBeUndefined()
    expect(moved.spec?.elements.box_c0_c0?.props?.content).toBe('留存')
    expect(moved.spec?.root).toBe('box')
    stream.push('{"id":"box_c0_c0","type":"Badge"}\n')
    expect(stream.finish('{"op":"remove","id":"box"}').spec?.root).toBe('box_c0_c0')
  })

  it('never commits a partial subtree if one nested child is invalid', () => {
    const stream = createGenUiStreamParser()
    const original = stream.push(card('完整'))
    const broken = stream.push('{"id":"box","type":"Grid","children":[{"type":"Text"},{"type":""}]}\n')
    expect(broken.diagnostics.some(d => d.path.includes('children[1]'))).toBe(true)
    expect(broken.spec).toEqual(original.spec)
  })

  it('stays within the element limit during many revisions', () => {
    const raw = Array.from({ length: 160 }, (_, i) => card(String(i))).join('')
    const parsed = parseGenUiStream(raw, { closed: true })
    expect(parsed.elementCount).toBe(3)
    expect(parsed.spec?.elements.box_c0_c0?.props?.content).toBe('159')
    expect(parsed.diagnostics).toEqual([])
  })
})

it('reuses a committed prefix when only a pending multiline tail is rewritten', () => {
  const stream = createGenUiStreamParser()
  const base = first + first
  const stable = stream.push(base)
  stream.push('{"type":"Text",\n"props": {\n')
  expect(stream.update(base + '{"type":"Grid",\n')).toBe(stable)
  expect(stream.update(base)).toBe(stable)
  expect(stream.finish('  ')).toBe(stable)
})

it('allows one element to reference an inline child declared in the same elements batch', () => {
  const batch = JSON.stringify({ elements: {
    owner: { type: 'Card', children: [{ id: 'child', type: 'Text', props: { content: 'same' } }] },
    consumer: { type: 'Stack', children: ['child'] },
  } })
  const parser = createGenUiStreamParser()
  const firstView = parser.push(batch + '\n')
  const final = parser.finish('{"op":"remove","id":"owner"}')
  expect(final.spec?.elements.child?.props?.content).toBe('same')
  expect(firstView.spec?.elements.owner?.children).toEqual(['child'])
  expect(final.spec?.elements.consumer?.children).toEqual(['child'])
})

it('restores a standalone envelope after retracting a partial multiline record', () => {
  const source = '{"elements":{"one":{"type":"Text"},"two":{"type":"Badge"}}}\n'
  const parser = createGenUiStreamParser()
  const original = parser.push(source)
  parser.update(source + '{\n"children": [\n')
  expect(parser.update(source)).toEqual(original)
})
