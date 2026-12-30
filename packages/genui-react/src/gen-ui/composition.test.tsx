// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { GenUI } from '../source.js'
import type { GenUiCatalog } from './gen-ui-types.js'

let node: HTMLDivElement
let root: Root
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  node = document.createElement('div')
  document.body.append(node)
  root = createRoot(node, { onCaughtError: () => {} })
})
afterEach(() => {
  act(() => root.unmount())
  node.remove()
  vi.unstubAllGlobals()
})

it('isolates renderer errors, hides raw exceptions and recovers on a later line', () => {
  const catalog: GenUiCatalog = {
    Reading: ({ props }) => {
      if (typeof props.pages !== 'number') throw new Error('internal debug data')
      return <strong>{props.pages} 页</strong>
    },
  }
  const partial = [
    '{"id":"root","type":"Grid","children":["a","b"]}',
    '{"id":"a","type":"Text","props":{"content":"正常内容"}}',
    '{"id":"b","type":"Reading"}',
    '',
  ].join('\n')
  const render = (source: string) => act(() => root.render(<GenUI source={source} bare streaming catalog={catalog} />))
  render(partial)
  expect(node.textContent).toContain('正常内容')
  expect(node.textContent).not.toContain('internal debug data')
  expect(node.querySelector('[role="status"]')?.textContent).toContain('Reading')
  render(partial + '{"id":"b","type":"Reading","props":{"pages":18}}\n')
  expect(node.textContent).toContain('正常内容')
  expect(node.textContent).toContain('18 页')
  expect(node.querySelector('[role="status"]')).toBeNull()
})

it('links a stepper to its panel and keeps keyboard focus and form values across nested steps', () => {
  const source = JSON.stringify({
    type: 'Stepper', props: { id: 'stage', steps: [{ title: '选择' }, { title: '预览' }] },
    children: [
      { type: 'Switch', props: { id: 'weekends', label: '周末阅读' } },
      { type: 'Text', props: { content: "每周 {{weekends ? 7 : 5}} 天" } },
    ],
  })
  act(() => root.render(<GenUI bare source={source} />))
  const steps = node.querySelectorAll<HTMLButtonElement>('[role="tab"]')
  expect(Array.from(steps, step => step.tabIndex)).toEqual([0, -1])
  act(() => node.querySelector<HTMLButtonElement>('[role="switch"]')!.click())
  act(() => { steps[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })) })
  expect(document.activeElement === steps[1]).toBe(true)
  const panel = node.querySelector('[role="tabpanel"]')!
  expect(steps[1]!.getAttribute('aria-controls')).toBe(panel.id)
  expect(panel.getAttribute('aria-labelledby')).toBe(steps[1]!.id)
  expect(panel.textContent).toContain('每周 7 天')
  act(() => { steps[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true })) })
  expect(node.querySelector('[role="switch"]')?.getAttribute('aria-checked')).toBe('true')
})

it('keeps the expanded accordion item attached to its id when the list is reordered', () => {
  const render = (ids: string[]) => act(() => root.render(<GenUI bare source={JSON.stringify({
    type: 'Accordion', props: { items: ids.map(id => ({ id, title: id, content: id + ' details' })) },
  })} />))
  render(['A', 'B'])
  act(() => node.querySelector('button')!.click())
  render(['B', 'A'])
  expect(node.textContent).toContain('A details')
  expect(node.textContent).not.toContain('B details')
  const button = node.querySelector('[aria-expanded="true"]')!
  const target = document.getElementById(button.getAttribute('aria-controls')!)!
  expect(target.textContent).toContain('A details')
})

it('reserves declared slots while streaming, preserves mounted siblings and removes unfilled slots at the end', () => {
  const start = '{"id":"root","type":"Grid","children":["first","second","third"]}\n'
    + '{"id":"second","type":"Text","props":{"content":"已经到达"}}\n'
  const render = (source: string, streaming: boolean) => act(() => root.render(<GenUI source={source} bare streaming={streaming} />))
  render(start, true)
  const slots = () => node.querySelectorAll('[data-gen-ui-pending]')
  expect(slots()).toHaveLength(2)
  const sibling = slots()[0]!.nextElementSibling
  expect(sibling?.textContent).toBe('已经到达')
  expect(slots()[0]!.getAttribute('aria-hidden')).toBe('true')
  const more = start + '{"id":"first","type":"Text","props":{"content":"第一项"}}\n'
  render(more, true)
  expect(slots()).toHaveLength(1)
  expect(slots()[0]!.previousElementSibling).toBe(sibling)
  render(more, false)
  expect(slots()).toHaveLength(0)
  expect(node.textContent).toContain('第一项')
})

it('does not reserve hidden components or create an unbounded list of placeholders', () => {
  const source = JSON.stringify({ type: 'Grid', children: [
    { type: 'Text', visibleWhen: 'false', props: { content: '隐藏' } },
    ...Array.from({ length: 120 }, (_, i) => 'missing' + i),
  ] }) + '\n'
  act(() => root.render(<GenUI source={source} bare streaming />))
  expect(node.textContent).not.toContain('隐藏')
  expect(node.querySelectorAll('[data-gen-ui-pending]')).toHaveLength(12)
})
