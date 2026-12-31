import { expect, it } from 'vitest'
import { GEN_UI_MAX_ELEMENTS, createGenUiStreamParser, normalizeGenUiSpec } from './index.js'

it('counts a parent before its inline children at the element limit', () => {
  const children = Array.from({ length: GEN_UI_MAX_ELEMENTS }, () => ({ type: 'Text' }))
  const root = { type: 'Stack', children }
  expect(normalizeGenUiSpec({ root: 'root', elements: { root } }).ok).toBe(false)
  children.pop()
  const ok = normalizeGenUiSpec({ root: 'root', elements: { root } })
  expect(ok.ok && Object.keys(ok.value.elements)).toHaveLength(GEN_UI_MAX_ELEMENTS)
})

it('keeps replacements and deletes at the element limit usable', () => {
  const stream = createGenUiStreamParser()
  const rows = Array.from({ length: GEN_UI_MAX_ELEMENTS }, (_, i) => JSON.stringify({ id: 'r' + i, type: 'Text' }))
  const body = ['{"meta":{"root":"r0"}}', ...rows].join('\n') + '\n'
  expect(stream.push(body).elementCount).toBe(GEN_UI_MAX_ELEMENTS)
  const result = stream.push('{"id":"r1","type":"Badge"}\n{"op":"remove","id":"r2"}\n{"id":"extra","type":"Text"}\n')
  expect(result.elementCount).toBe(GEN_UI_MAX_ELEMENTS)
  expect(result.spec?.elements.r1.type).toBe('Badge')
  expect(result.spec?.elements.extra.type).toBe('Text')
  expect(result.diagnostics).toEqual([])
})
