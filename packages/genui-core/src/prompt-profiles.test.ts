import { expect, it } from 'vitest'
import {
  buildGenUiPrompt, buildGenUiInlinePrompt, buildGenUiToolDescription, createGenUiLibrary,
  genUiExample, normalizeGenUiSpec, parseGenUiStream,
} from './index.js'

const library = createGenUiLibrary({
  Book: { description: '图书信息', props: { title: { type: 'string' } } },
})

it.each([
  ['dashboard', 'Chart', 'Input'],
  ['comparison', 'Compare', 'Chart'],
  ['form', 'Slider', 'Chart'],
  ['guide', 'Stepper', 'Table'],
] as const)('offers a concise, runnable %s example in both channels', (intent, included, excluded) => {
  const inline = genUiExample({ intent })
  const tool = genUiExample({ intent, channel: 'tool' })
  const result = parseGenUiStream(inline, { closed: true })
  const args = JSON.parse(tool)
  expect(args.title).toBeTruthy()
  const normalized = normalizeGenUiSpec(args)
  if (!result.spec || !normalized.ok) throw new Error('invalid example')
  expect(result.spec).toEqual(normalized.value)
  expect(library.validate(result.spec)).toEqual([])
  for (const channel of ['inline', 'tool'] as const) {
    const prompt = buildGenUiPrompt({ intent, channel })
    const full = channel === 'tool' ? buildGenUiToolDescription() : buildGenUiInlinePrompt()
    expect(prompt.length).toBeLessThan(full.length / 2)
    expect(prompt).toContain(channel === 'inline' ? inline : tool)
    expect(prompt).toContain(included + '(')
    expect(prompt).not.toContain(excluded + '(')
    for (const el of Object.values(result.spec.elements)) expect(prompt).toContain(el.type + '(')
    expect(prompt).not.toContain('Book(')
    expect(library.promptFor({ intent, channel })).toContain('Book({ title: string })')
  }
})

it('rejects unknown intent and channel names at the JS boundary', () => {
  expect(() => buildGenUiPrompt({ intent: 'constructor' as never })).toThrow()
  expect(() => genUiExample({ intent: 'form', channel: 'xml' as never })).toThrow()
})
