// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { GenUI, GenUiScopeProvider } from '../index.js'

const submitSource = '{"type":"Button","props":{"action":"submit","label":"发送"}}'
const toolSource = [
  '{"meta":{"sharedScope":"weather"}}',
  '{"state":{"city":"杭州"}}',
  '{"type":"Text","props":{"content":"城市 {{city}}"}}',
  '{"type":"Button","props":{"action":"callTool","toolName":"weather","label":"查询"}}',
].join('\n')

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
})

function button() {
  const node = host.querySelector<HTMLButtonElement>('[data-testid="gen-ui-button"]')
  if (!node) throw new Error('Expected an action button')
  return node
}

it.each(['throw', 'reject'])('lets users retry after a submit handler fails (%s)', async (mode) => {
  const submit = vi.fn(() => {}).mockImplementationOnce(() => {
    if (mode === 'throw') throw new Error('offline')
    return Promise.reject(new Error('offline'))
  })
  act(() => root.render(<GenUI source={submitSource} bare onSubmit={submit} />))
  await act(async () => button().click())
  expect(host.querySelector('[role="alert"]')?.textContent).toContain('提交失败')
  expect(button().disabled).toBe(false)
  await act(async () => button().click())
  expect(submit).toHaveBeenCalledTimes(2)
  expect(host.querySelector('[role="alert"]')).toBeNull()
  expect(button().textContent).toContain('已提交')
})

it('isolates a new card from an outstanding submission and its late error', async () => {
  const pending = Promise.withResolvers<void>()
  const render = (id: string) => act(() => root.render(
    <GenUI cardId={id} source={submitSource} bare onSubmit={() => pending.promise} />,
  ))
  render('first')
  act(() => button().click())
  expect(button().disabled).toBe(true)
  render('second')
  const blocked = button().disabled
  await act(async () => pending.reject(new Error('late failure')))
  expect(blocked).toBe(false)
  expect(host.querySelector('[role="alert"]')).toBeNull()
})

it('ignores a late tool patch after switching cards in the same shared scope', async () => {
  const pending = Promise.withResolvers<unknown>()
  const render = (id: string) => act(() => root.render(
    <GenUiScopeProvider>
      <GenUI cardId={id} source={toolSource} bare onCallTool={() => pending.promise} />
    </GenUiScopeProvider>,
  ))
  render('first')
  act(() => button().click())
  expect(button().disabled).toBe(true)
  render('second')
  const blocked = button().disabled
  await act(async () => pending.resolve({ statePatch: { city: '南京' } }))
  expect(host.textContent).toContain('城市 杭州')
  expect(blocked).toBe(false)
})

it('keeps an in-flight tool request on a same-card render', async () => {
  const pending = Promise.withResolvers<unknown>()
  const render = () => act(() => root.render(
    <GenUI cardId="same" source={toolSource} bare onCallTool={() => pending.promise} />,
  ))
  render()
  act(() => button().click())
  render()
  expect(button().disabled).toBe(true)
  await act(async () => pending.resolve({ statePatch: { city: '南京' } }))
  expect(host.textContent).toContain('城市 南京')
  expect(button().disabled).toBe(false)
})

const sequence = JSON.stringify({ type: 'Button', props: { label: '保存计划', actions: [
  { type: 'query', toolName: 'lookup', resultKey: 'book' },
  { type: 'mutation', toolName: 'save', args: { id: '{{book.id}}' }, resultKey: 'saved' },
  { type: 'setState', patch: { done: '{{saved}}' } },
] } })

it('requires an explicit registration for every step, even with legacy handlers', async () => {
  const legacy = vi.fn()
  const lookup = vi.fn()
  for (const actions of [sequence, '{"type":"Button","props":{"actions":null}}']) {
    act(() => root.render(<GenUI source={actions} bare onAction={legacy} onCallTool={legacy} onSubmit={legacy}
      tools={{ queries: { lookup, save: legacy } }} />))
    expect(button().disabled).toBe(true)
    await act(async () => button().click())
  }
  expect(legacy).not.toHaveBeenCalled()
  expect(lookup).not.toHaveBeenCalled()
})

it('dispatches only on a completed card, locks rapid clicks and commits one update', async () => {
  const pending = Promise.withResolvers<{ id: number }>()
  const lookup = vi.fn(() => pending.promise)
  const save = vi.fn(() => true)
  const changed = vi.fn()
  const tools = { queries: { lookup }, mutations: { save } }
  const render = (streaming: boolean) => act(() => root.render(
    <GenUI source={sequence + '\n'} bare streaming={streaming} tools={tools} onStateChange={changed} />,
  ))
  render(true)
  expect(button().disabled).toBe(true)
  render(false)
  expect(lookup).not.toHaveBeenCalled()
  act(() => { button().click(); button().click() })
  expect(button().getAttribute('aria-busy')).toBe('true')
  expect(lookup).toHaveBeenCalledTimes(1)
  expect(changed).not.toHaveBeenCalled()
  await act(async () => pending.resolve({ id: 42 }))
  expect(save).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ args: { id: 42 } }))
  expect(changed).toHaveBeenCalledTimes(1)
  expect(changed.mock.calls[0][0]).toEqual({ book: { id: 42 }, saved: true, done: true })
  expect(button().disabled).toBe(false)
})

it('validates visible required fields before starting a sequence that writes data', async () => {
  const lookup = vi.fn()
  const tools = { queries: { lookup }, mutations: { save: vi.fn() } }
  const source = '{"type":"Input","props":{"id":"note","label":"书评","required":true}}\n' + sequence
  act(() => root.render(<GenUI source={source} bare tools={tools} />))
  await act(async () => button().click())
  expect(lookup).not.toHaveBeenCalled()
  expect(host.querySelector('input')?.getAttribute('aria-invalid')).toBe('true')
})

it('stops on rejection and keeps staged data private until a successful retry', async () => {
  const changed = vi.fn()
  const save = vi.fn().mockRejectedValueOnce(Error('private details')).mockResolvedValueOnce(true)
  const tools = { queries: { lookup: () => ({ id: 5 }) }, mutations: { save } }
  act(() => root.render(<GenUI source={sequence} bare tools={tools} onStateChange={changed} />))
  await act(async () => button().click())
  expect(host.querySelector('[role="alert"]')?.textContent).toContain('第 2 步')
  expect(host.textContent).not.toContain('private details')
  expect(changed).not.toHaveBeenCalled()
  await act(async () => button().click())
  expect(host.querySelector('[role="alert"]')).toBeNull()
  expect(changed).toHaveBeenCalledTimes(1)
})

it('aborts pending work after a local edit, without clearing the lock of a newer request', async () => {
  const first = Promise.withResolvers<{ id: number }>()
  const second = Promise.withResolvers<{ id: number }>()
  const lookup = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
  const save = vi.fn(() => true)
  const tools = { queries: { lookup }, mutations: { save } }
  const source = '{"type":"Switch","props":{"id":"weekend","label":"周末"}}\n' + sequence
  act(() => root.render(<GenUI source={source} bare tools={tools} />))
  act(() => button().click())
  act(() => host.querySelector<HTMLButtonElement>('[role="switch"]')!.click())
  expect(button().disabled).toBe(false)
  act(() => button().click())
  await act(async () => first.resolve({ id: 1 }))
  expect(button().disabled).toBe(true)
  expect(save).not.toHaveBeenCalled()
  await act(async () => second.resolve({ id: 2 }))
  expect(save).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ args: { id: 2 } }))
})

it('cancels obsolete queries before they can dispatch a mutation on a replaced source', async () => {
  const pending = Promise.withResolvers<{ id: number }>()
  const lookup = vi.fn((_request: { signal: AbortSignal }) => pending.promise)
  const save = vi.fn()
  const tools = { queries: { lookup }, mutations: { save } }
  const render = (source: string) => act(() => root.render(<GenUI cardId="same" source={source} bare tools={tools} />))
  render(sequence)
  act(() => button().click())
  render(sequence.replace('保存计划', '保存新计划'))
  expect(lookup.mock.calls[0][0].signal.aborted).toBe(true)
  expect(button().disabled).toBe(false)
  await act(async () => pending.resolve({ id: 1 }))
  expect(save).not.toHaveBeenCalled()
})
