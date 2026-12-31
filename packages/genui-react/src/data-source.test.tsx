// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { GenUiQueryCache } from '@yitom/genui-core'
import { GenUI, type GenUiActionRequest } from './index.js'

const text = '{"type":"Text","props":{"content":"剩余 {{left}} 页"}}'
const source = ['{"state":{"left":"等待"}}', text].join('\n')
const dataSource = { toolName: 'count', resultKey: 'left', refreshMs: 1000 }
let host: HTMLDivElement
let root: Root

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.useFakeTimers()
  host = document.createElement('div')
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})
async function tick(ms: number) {
  await act(async () => vi.advanceTimersByTimeAsync(ms))
}

it('reads only on host opt-in after streaming and never stores automatic data in form state', async () => {
  const count = vi.fn(() => 0)
  const tools = { queries: { count } }
  const change = vi.fn()
  const submit = vi.fn()
  const body = source + '\n{"type":"Button","props":{"label":"提交"}}\n'
  const render = (streaming: boolean, enabled: boolean) => act(async () => root.render(
    <GenUI source={body} bare streaming={streaming} tools={tools} onSubmit={submit} onStateChange={change}
      dataSource={enabled ? dataSource : undefined} />,
  ))
  await render(false, false)
  await render(true, true)
  expect(count).not.toHaveBeenCalled()
  await render(false, true)
  expect(host.textContent).toContain('剩余 0 页')
  expect(change).not.toHaveBeenCalled()
  await act(async () => host.querySelector('button')!.click())
  expect(submit.mock.calls[0][0].state).toEqual({ left: '等待' })
})

it('serializes refreshes, bypasses the TTL, retains the last value on error and stops on unmount', async () => {
  const slow = Promise.withResolvers<number>()
  const count = vi.fn().mockReturnValueOnce(slow.promise).mockRejectedValueOnce(Error('private')).mockResolvedValue(21)
  const tools = { queries: { count }, queryCache: new GenUiQueryCache(60000) }
  await act(async () => root.render(<GenUI source={source} bare tools={tools} dataSource={dataSource} />))
  expect(host.querySelector('[role=status]')).toBeTruthy()
  await tick(5000)
  expect(count).toHaveBeenCalledTimes(1)
  await act(async () => slow.resolve(42))
  expect(host.textContent).toContain('剩余 42 页')
  await tick(1000)
  expect(host.querySelector('[role=alert]')?.textContent).toContain('上次')
  expect(host.textContent).not.toContain('private')
  expect(host.textContent).toContain('剩余 42 页')
  await tick(1000)
  expect(host.textContent).toContain('剩余 21 页')
  expect(host.querySelector('[role=alert]')).toBeNull()
  await act(async () => root.render(null))
  await tick(5000)
  expect(count).toHaveBeenCalledTimes(3)
})

it('cancels replaced arguments, hides old results, ignores late completions and avoids unrelated reloads', async () => {
  const slow = Promise.withResolvers<number>()
  const count = vi.fn(({ args }: GenUiActionRequest) => args.city === 'old' ? slow.promise : 7)
  const tools = { queries: { count } }
  const render = (city: string) => act(async () => root.render(
    <GenUI source={source} bare tools={tools} dataSource={{ ...dataSource, args: { city } }} />,
  ))
  await render('old')
  await render('new')
  expect(count.mock.calls[0][0].signal.aborted).toBe(true)
  await act(async () => slow.resolve(100))
  await render('new')
  expect(count).toHaveBeenCalledTimes(2)
  expect(host.textContent).toContain('剩余 7 页')
})

it('refreshes a bound query when a field changes and after a mutation', async () => {
  let pages = 30
  const count = vi.fn(({ args }: GenUiActionRequest) => args.weekend ? pages : 20)
  const tools = { queries: { count }, mutations: { save: () => { pages = 10 } } }
  const body = [source, '{"type":"Switch","props":{"id":"weekend","defaultValue":false}}',
    '{"type":"Button","props":{"actions":[{"type":"mutation","toolName":"save","when":"left == 30"}]}}'].join('\n')
  await act(async () => root.render(<GenUI source={body} bare tools={tools}
    dataSource={{ toolName: 'count', resultKey: 'left', args: { weekend: '{{weekend}}' } }} />))
  expect(host.textContent).toContain('剩余 20 页')
  await act(async () => host.querySelector<HTMLButtonElement>('[role=switch]')!.click())
  expect(host.textContent).toContain('剩余 30 页')
  await act(async () => host.querySelector<HTMLButtonElement>('[data-testid="gen-ui-button"]')!.click())
  expect(host.textContent).toContain('剩余 10 页')
  expect(count).toHaveBeenCalledTimes(3)
})

it('does not signal success or reload when all mutation guards are false', async () => {
  const count = vi.fn(() => 0)
  const reserve = vi.fn()
  const tools = { queries: { count }, mutations: { reserve } }
  const body = source + '\n{"type":"Button","props":{"actions":[{"type":"mutation","toolName":"reserve","when":"left > 0"}]}}'
  await act(async () => root.render(<GenUI source={body} bare tools={tools} dataSource={dataSource} />))
  await act(async () => host.querySelector('button')!.click())
  expect(host.textContent).toContain('已跳过')
  expect(reserve).not.toHaveBeenCalled()
  expect(count).toHaveBeenCalledTimes(1)
})

it('cancels pending actions when the host changes the source arguments', async () => {
  const pending = Promise.withResolvers<number>()
  const reserve = vi.fn()
  const tools = { queries: { count: () => 1, check: () => pending.promise }, mutations: { reserve } }
  const body = source + '\n{"type":"Button","props":{"actions":[{"type":"query","toolName":"check"},{"type":"mutation","toolName":"reserve"}]}}'
  const render = (id: number) => act(async () => root.render(<GenUI source={body} bare tools={tools}
    dataSource={{ ...dataSource, args: { id } }} />))
  await render(1)
  act(() => host.querySelector('button')!.click())
  await render(2)
  await act(async () => pending.resolve(1))
  expect(reserve).not.toHaveBeenCalled()
})

it('pauses hidden polling and refreshes once on visibility change', async () => {
  const count = vi.fn(() => 15)
  const tools = { queries: { count } }
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
  await act(async () => root.render(<GenUI source={source} bare tools={tools} dataSource={dataSource} />))
  await tick(3000)
  expect(count).not.toHaveBeenCalled()
  hidden.mockReturnValue(false)
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
  expect(count).toHaveBeenCalledTimes(1)
  await tick(1000)
  expect(count).toHaveBeenCalledTimes(2)
})
