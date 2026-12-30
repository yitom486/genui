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
