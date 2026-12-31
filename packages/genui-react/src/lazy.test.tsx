// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, expectTypeOf, it, vi } from 'vitest'
import { createGenUiLibrary, selectGenUiDefinitions } from '@yitom/genui-core'
import { createLazyGenUiCatalog, GenUI, type GenUiRenderers } from './index.js'

const definitions = {
  Book: { description: '选书', props: { title: { type: 'string' } } },
  Stars: { description: '星级', props: { value: { type: 'number' } } },
} as const
const library = createGenUiLibrary(selectGenUiDefinitions(definitions, ['Book']))
type Book = GenUiRenderers<typeof library.definitions>['Book']
const source = '{"type":"Book","props":{"title":"春"}}'
const sibling = '{"type":"Text","props":{"content":"其他内容"}}'
let host: HTMLDivElement
let root: Root

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  host = document.createElement('div')
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('narrows the prompt, validation and allowed loaders using the same host selection', async () => {
  expectTypeOf<keyof typeof library.definitions>().toEqualTypeOf<'Book'>()
  for (const prompt of [library.inlinePrompt, library.toolDescription,
    library.promptFor({ intent: 'form', detail: 'brief' })]) {
    expect(prompt).toContain('Book(')
    expect(prompt).not.toContain('Stars(')
  }
  expect(library.validate({ root: 's', elements: { s: { type: 'Stars' } } })[0].path).toBe('elements.s.type')
  const loaders = { Book: vi.fn(), Stars: vi.fn() }
  const { catalog, preload } = createLazyGenUiCatalog(library, loaders)
  expect(Object.keys(catalog)).toEqual(['Book'])
  // @ts-expect-error Unselected extensions cannot be preloaded.
  await expect(preload('Stars')).rejects.toThrow('Stars')
  await act(async () => root.render(<GenUI bare catalog={catalog}
    source={'{"type":"Stars"}\n{"type":"Book","props":{"title":1}}'} />))
  expect(host.textContent).toContain('未注册组件')
  expect(host.textContent).toContain('参数不完整')
  expect(loaders.Book).not.toHaveBeenCalled()
  expect(loaders.Stars).not.toHaveBeenCalled()
})

it('rejects duplicate, unknown and inherited names and missing loaders at setup', () => {
  for (const name of ['constructor', '__proto__', 'Missing', 'Book']) {
    expect(() => selectGenUiDefinitions(definitions, ['Book', name as 'Book'])).toThrow()
  }
  // @ts-expect-error Book is required.
  expect(() => createLazyGenUiCatalog(library, {})).toThrow('Book')
  expect(selectGenUiDefinitions(definitions, [])).toEqual({})
})

it('shares one in-flight module, isolates suspense and preserves typed state bindings', async () => {
  const pending = Promise.withResolvers<{ default: Book }>()
  const load = vi.fn(() => pending.promise)
  const { catalog, preload } = createLazyGenUiCatalog(library, { Book: load })
  expect(load).not.toHaveBeenCalled()
  const body = ['{"state":{"name":"夏"}}', source, source.replace('春', '{{name}}'), sibling].join('\n')
  await act(async () => root.render(<GenUI bare catalog={catalog} source={body} />))
  expect(host.textContent).toContain('其他内容')
  expect(host.textContent).toContain('正在加载')
  const warm = preload('Book')
  await act(async () => {
    pending.resolve({ default: ({ props }) => {
      expectTypeOf(props.title).toEqualTypeOf<string>()
      return <strong>{props.title}</strong>
    } })
    await warm
  })
  expect(host.textContent).toContain('春夏')
  await preload('Book')
  expect(load).toHaveBeenCalledTimes(1)
})

it('keeps siblings readable on failed imports and allows retry after a failed preload', async () => {
  const load = vi.fn().mockRejectedValue(Error('private path'))
  const { catalog, preload } = createLazyGenUiCatalog(library, { Book: load })
  await expect(preload('Book')).rejects.toThrow('private path')
  vi.spyOn(console, 'error').mockImplementation(() => {})
  await act(async () => root.render(<GenUI bare catalog={catalog} source={[source, sibling].join('\n')} />))
  expect(load).toHaveBeenCalledTimes(2)
  expect(host.textContent).toContain('其他内容')
  expect(host.textContent).toContain('暂时无法显示')
  expect(host.textContent).not.toContain('private path')
})
