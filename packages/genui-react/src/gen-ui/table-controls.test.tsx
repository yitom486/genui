// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { GenUI } from '../source.js'

let host: HTMLDivElement
let root: Root
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
})

function render(...rows: unknown[]) {
  const source = rows.map(row => JSON.stringify(row)).join('\n')
  act(() => root.render(<GenUI bare source={source} cardId="test" />))
}
function key(el: Element, key: string) {
  act(() => { el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })) })
}
function text(value: string) {
  const input = host.querySelector('input')!
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const names = () => Array.from(host.querySelectorAll('[data-testid=gen-ui-table] tbody tr td:first-child'), td => td.textContent)
const books = [
  { name: 'A', pages: '1,024', progress: '9%' },
  { name: 'B', pages: null, progress: '85%' },
  { name: 'C', pages: 80, progress: '100%' },
  { name: 'D', pages: 80, progress: '' },
]

it('orders numeric cells stably in both directions, keeps blanks last and exposes the direction', () => {
  render({ type: 'Table', props: { rows: books } })
  const headers = host.querySelectorAll('th')
  const sort = (i: number) => act(() => headers[i]!.querySelector('button')!.click())
  sort(1)
  expect(names()).toEqual(['C', 'D', 'A', 'B'])
  expect(headers[1]!.getAttribute('aria-sort')).toBe('ascending')
  sort(1)
  expect(names()).toEqual(['A', 'C', 'D', 'B'])
  expect(headers[1]!.getAttribute('aria-sort')).toBe('descending')
  sort(2)
  expect(names()).toEqual(['A', 'B', 'C', 'D'])
  expect(headers[1]!.hasAttribute('aria-sort')).toBe(false)
  expect(headers[2]!.getAttribute('aria-sort')).toBe('ascending')
})

it('filters resolved visible cells, never hidden data, and restores all rows on clear', () => {
  render(
    { type: 'Input', props: { id: 'q', label: '查找' } },
    { state: { name: 'Cloud 21' } },
    { type: 'Table', props: { caption: '记录', columns: ['name'], search: '{{q}}',
      rows: [{ name: '{{name}}' }, { name: 'Paper', hidden: 'cloud' }] } },
  )
  text('  ＣＬＯＵＤ  ')
  expect(names()).toEqual(['Cloud 21'])
  expect(host.querySelector('[role="status"]')?.textContent).toContain('1 / 2')
  text('missing')
  expect(host.textContent).toContain('没有匹配的记录')
  text('')
  expect(names()).toEqual(['Cloud 21', 'Paper'])
})

it('accepts data bound from state, ignores malformed rows and keeps data strings literal', () => {
  render(
    { state: { title: 'private', records: [null, 4, [], { a: '{{title}}' }, { a: 'B', b: 0 }] } },
    { type: 'Table', props: { rows: '{{records}}' } },
  )
  expect(names()).toEqual(['{{title}}', 'B'])
  expect(host.querySelectorAll('th')).toHaveLength(2)
  expect(host.querySelector('tbody tr:last-child td:last-child')?.textContent).toBe('0')
})

it('drops invalid sort columns on a stream update and preserves the empty table header', () => {
  const renderTable = (columns: string[], rows: unknown[], sortable = true) =>
    render({ type: 'Table', props: { columns, rows, sortable } })
  renderTable(['name', 'pages'], books)
  act(() => host.querySelectorAll('th button')[1]!.dispatchEvent(new MouseEvent('click', { bubbles: true })))
  renderTable(['name'], books)
  expect(names()).toEqual(['A', 'B', 'C', 'D'])
  renderTable(['name'], [], false)
  expect(host.querySelector('th')?.textContent).toBe('name')
  expect(host.querySelector('th button')).toBeNull()
  expect(host.textContent).toContain('暂无数据')
})

function press(label: string) {
  const button = Array.from(host.querySelectorAll('button')).find(b => b.textContent === label)
  if (!button) throw new Error('Missing button ' + label)
  act(() => button.click())
}

it('renders just the first page on the server, keeping controls out of single-page tables', () => {
  const ssr = (pageSize: number) => renderToStaticMarkup(<GenUI bare source={JSON.stringify({
    type: 'Table', props: { rows: books, pageSize, columns: ['name'] },
  })} />)
  const html = ssr(2)
  expect(html).toContain('>B<')
  expect(html).not.toContain('>C<')
  expect(html).toContain('下一页')
  expect(ssr(4)).not.toContain('下一页')
})

it('keeps two tables independent even when their columns and data match', () => {
  const props = { rows: books, pageSize: 2 }
  render({ id: 'one', type: 'Table', props }, { id: 'two', type: 'Table', props })
  press('pages')
  expect(names()).toEqual(['C', 'D', 'A', 'B'])
  press('下一页')
  expect(names()).toEqual(['A', 'B', 'A', 'B'])
  expect(host.querySelectorAll('th[aria-sort]')).toHaveLength(1)
  const tables = host.querySelectorAll('table')
  expect(tables[0]!.id).not.toBe(tables[1]!.id)
})

it('retains sort in a tab without emitting a form state change', () => {
  const change = vi.fn()
  const source = JSON.stringify({ type: 'Tabs', props: { tabs: ['书目', '计划'] }, children: [
    { id: 'list', type: 'Table', props: { rows: books } },
    { type: 'Text', props: { content: '内容' } },
  ] })
  act(() => root.render(<GenUI bare source={source} onStateChange={change} />))
  press('pages')
  expect(names()).toEqual(['C', 'D', 'A', 'B'])
  press('计划')
  expect(names()).toEqual([])
  press('书目')
  expect(names()).toEqual(['C', 'D', 'A', 'B'])
  expect(change).not.toHaveBeenCalled()
})

it('forgets a removed sort column even when it reappears', () => {
  const table = (columns: string[]) => render({ id: 'list', type: 'Table', props: { columns, rows: books } })
  table(['name', 'pages'])
  press('pages')
  table(['name'])
  table(['name', 'pages'])
  expect(names()).toEqual(['A', 'B', 'C', 'D'])
  expect(host.querySelector('[aria-sort]')).toBeNull()
})

it('paginates after filtering and global sorting, resetting the page on query or sort changes', () => {
  render(
    { type: 'Input', props: { id: 'q', label: '查找' } },
    { type: 'Table', props: { caption: '书目', rows: books, search: '{{q}}', pageSize: 2 } },
  )
  expect(names()).toEqual(['A', 'B'])
  const nav = host.querySelector('nav[aria-label="书目分页"]')!
  expect(nav.textContent).toContain('1 / 2')
  const prev = nav.querySelector('button')!
  const next = nav.querySelector<HTMLButtonElement>('button:last-child')!
  expect(prev.getAttribute('aria-disabled')).toBe('true')
  next.focus()
  press('下一页')
  expect(document.activeElement === next).toBe(true)
  expect(next.getAttribute('aria-disabled')).toBe('true')
  press('下一页')
  expect(next.getAttribute('aria-controls')).toBe(host.querySelector('table')?.id)
  expect(names()).toEqual(['C', 'D'])
  press('pages')
  expect(names()).toEqual(['C', 'D'])
  expect(nav.textContent).toContain('1 / 2')
  press('下一页')
  expect(names()).toEqual(['A', 'B'])
  press('上一页')
  expect(names()).toEqual(['C', 'D'])
  press('下一页')
  text('80')
  expect(names()).toEqual(['C', 'D'])
  expect(host.querySelector('nav')).toBeNull()
  expect(host.textContent).toContain('2 / 4 条')
  text('')
  expect(names()).toEqual(['C', 'D'])
})

it('clamps a shortened last page, clears stale pages and supports bound page sizes', () => {
  const table = (length: number, size: unknown) => render(
    { state: { size } },
    { id: 'list', type: 'Table', props: { rows: books.slice(0, length), pageSize: '{{size}}' } },
  )
  table(4, 1)
  press('下一页')
  press('下一页')
  press('下一页')
  expect(names()).toEqual(['D'])
  table(2, 1)
  expect(names()).toEqual(['B'])
  table(4, 1)
  expect(names()).toEqual(['B'])
  table(4, 3)
  expect(names()).toEqual(['A', 'B', 'C'])
  press('下一页')
  expect(names()).toEqual(['D'])
  for (const invalid of [0, -1, 1.5, 'bad', true, null]) {
    table(4, invalid)
    expect(names()).toHaveLength(4)
    expect(host.querySelector('nav')).toBeNull()
  }
})

it('clears the local view on reset, element removal or a different card', () => {
  const table = { id: 'list', type: 'Table', props: { rows: books, pageSize: 2 } }
  const reset = { id: 'btn', type: 'Button', props: { action: 'reset', label: '重置' } }
  render(table, reset)
  press('name')
  press('下一页')
  act(() => host.querySelector<HTMLButtonElement>('[data-action="reset"]')!.click())
  expect(names()).toEqual(['A', 'B'])
  expect(host.querySelector('[aria-sort]')).toBeNull()
  press('下一页')
  render(reset)
  render(table, reset)
  expect(names()).toEqual(['A', 'B'])
  press('下一页')
  act(() => root.render(<GenUI bare source={JSON.stringify(table)} cardId="other" />))
  expect(names()).toEqual(['A', 'B'])
})

it('connects text labels, hints and checklists to the right controls even across repeated fields', () => {
  render(
    { type: 'Input', props: { id: 'q', label: '关键词', description: '本地搜索' } },
    { type: 'Input', props: { id: 'q', label: '笔记', multiline: true } },
    { type: 'Input', props: { id: 'extra', placeholder: '补充说明' } },
    { type: 'Checklist', props: { id: 'books', label: '清单', items: ['A','B','C'] } },
  )
  const labels = host.querySelectorAll('label')
  const input = host.querySelector('input')!
  expect(input.id).not.toBe('')
  expect(labels[0]!.htmlFor).toBe(input.id)
  expect(labels[1]!.htmlFor).toBe(host.querySelector('textarea')!.id)
  expect(labels[0]!.htmlFor).not.toBe(labels[1]!.htmlFor)
  expect(document.getElementById(input.getAttribute('aria-describedby')!)?.textContent).toBe('本地搜索')
  expect(host.querySelectorAll('input')[1]?.getAttribute('aria-label')).toBe('补充说明')
  expect(host.querySelector('[role="progressbar"]')?.getAttribute('aria-label')).toContain('清单')
})

it.each(['Segmented','Select'])('moves focus and selection together in a %s group', type => {
  render({ type, props: { id: 'v', options: ['A', 'B', 'C'] } }, { type: 'Text', props: { content: '选择 {{v}}' } })
  const choices = Array.from(host.querySelectorAll<HTMLButtonElement>('[role="radio"]'))
  expect(choices.map(b => b.tabIndex)).toEqual([0, -1, -1])
  key(choices[0]!, 'ArrowLeft')
  expect(document.activeElement === choices[2]).toBe(true)
  expect(choices[2]!.getAttribute('aria-checked')).toBe('true')
  expect(host.textContent).toContain('选择 C')
  key(choices[2]!, 'Home')
  expect(choices.map(b => b.tabIndex)).toEqual([0, -1, -1])
  key(choices[0]!, 'ArrowDown')
  expect(host.textContent).toContain('选择 B')
})

it('links the tab panel to the active tab, including the first value before interaction', () => {
  render(
    { type: 'Tabs', props: { id: 'section', tabs: [{ id: 'plan', label: '计划' }, { id: 'review', label: '回顾' }] },
      children: [{ type: 'Text', props: { content: '当前 {{section}}' } }, { type: 'Text', props: { content: '完成 {{section}}' } }] },
  )
  const tabs = host.querySelectorAll<HTMLButtonElement>('[role="tab"]')
  expect(host.textContent).toContain('当前 plan')
  key(tabs[0]!, 'End')
  expect(tabs[1]!.tabIndex).toBe(0)
  expect(tabs[0]!.tabIndex).toBe(-1)
  const panel = host.querySelector<HTMLElement>('[role="tabpanel"]')!
  expect(panel.getAttribute('aria-labelledby')).toBe(tabs[1]!.id)
  expect(tabs[1]!.getAttribute('aria-controls')).toBe(panel.id)
  expect(panel.textContent).toBe('完成 review')
})

it('draws progress only for valid values, keeps the text and sorts percentages consistently', () => {
  render({ type: 'Table', props: {
    columns: ['title', { key: 'read', format: 'progress' }],
    rows: [{ title: 'A', read: '90%' }, { title: 'B', read: 9 }, { title: 'C', read: null }, { title: 'D', read: '待定' }],
  } })
  const original = host.querySelector('tbody tr')
  expect(host.querySelectorAll('td [data-progress]')).toHaveLength(2)
  expect(host.querySelectorAll('tbody tr')[1]?.textContent).toContain('9%')
  act(() => { host.querySelectorAll('th button')[1]!.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
  expect(names()).toEqual(['B', 'A', 'D', 'C'])
  expect(host.querySelectorAll('tbody tr')[1] === original).toBe(true)
  expect(host.querySelector('tbody tr [data-progress]')?.getAttribute('data-progress')).toBe('9')
})

it('leaves multi-select choices independently tabbable and does not hijack modified arrows', () => {
  render({ type: 'Select', props: { id: 'tags', multi: true, options: ['A','B'] } },
    { type: 'Segmented', props: { id: 'time', options: ['morning', 'evening'] } })
  const buttons = host.querySelectorAll('button')
  expect(buttons[0]!.tabIndex).toBe(0)
  expect(buttons[1]!.tabIndex).toBe(0)
  act(() => { buttons[0]!.click(); buttons[1]!.click() })
  expect(host.querySelectorAll('[aria-pressed=true]')).toHaveLength(2)
  act(() => { buttons[2]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', ctrlKey: true, bubbles: true })) })
  expect(buttons[2]!.getAttribute('aria-checked')).toBe('true')
})

const groups = [{ group: 0, sum: 8 }, { group: 1, sum: 10 }, { group: 10, sum: 6 }]
const grouped = [
  { name: 'A', group: 0 }, { name: 'B', group: 1 }, { name: 'C', group: 10 },
  { name: 'D', group: 1 }, { name: 'E', group: '1' },
]
it.each(['bar', 'radar', 'heatmap', 'stackedBar'])('links %s to a typed exact filter without resetting the sort', chartType => {
  render(
    { type: 'Chart', props: { chartType, data: groups, xKey: 'group', selectionKey: 'chosen' } },
    { type: 'Table', props: { rows: grouped, filter: { group: '{{chosen}}' }, pageSize: 1 } },
  )
  press('name')
  press('下一页')
  expect(names()).toEqual(['B'])
  const plot = host.querySelector('[role=slider]')!
  key(plot, 'Home')
  expect(names()).toEqual(['A'])
  expect(host.textContent).toContain('1 / 5 条')
  key(plot, chartType === 'heatmap' ? 'ArrowDown' : 'ArrowRight')
  expect(host.textContent).toContain('2 / 5 条')
  expect(names()).toEqual(['B'])
  press('下一页')
  expect(names()).toEqual(['D'])
  key(plot, 'Escape')
  expect(names()).toEqual(['A'])
  expect(host.querySelector('th[aria-sort]')?.getAttribute('aria-sort')).toBe('ascending')
})

it('synchronizes selections across plots and never commits pointer previews', () => {
  const chart = { data: groups, xKey: 'group', selectionKey: 'chosen' }
  render({ state: { chosen: 1 } },
    { type: 'Chart', props: { ...chart, chartType: 'donut' } },
    { type: 'Chart', props: { ...chart, chartType: 'line' } },
    { type: 'Table', props: { rows: grouped, filter: { group: '{{chosen}}' } } })
  const buttons = host.querySelectorAll<HTMLButtonElement>('[data-chart-type=donut] button')
  const plot = host.querySelector('[role=slider]')!
  expect(buttons[1]?.getAttribute('aria-pressed')).toBe('true')
  expect(names()).toEqual(['B', 'D'])
  act(() => { buttons[2]!.dispatchEvent(new PointerEvent('pointerover', { pointerType: 'mouse', bubbles: true })) })
  expect(names()).toEqual(['B', 'D'])
  act(() => buttons[2]!.click())
  expect(plot.getAttribute('aria-valuenow')).toBe('3')
  expect(names()).toEqual(['C'])
  key(plot, 'Home')
  expect(buttons[0]?.getAttribute('aria-pressed')).toBe('true')
  act(() => buttons[0]!.click())
  expect(names()).toHaveLength(5)
})

it('combines search with multiple visible fields while ignoring hidden and null criteria', () => {
  render({ type: 'Table', props: {
    rows: [{ name: 'Ab', done: false }, { name: 'Abc', done: true }, { name: 'BA', done: false }],
    columns: ['name', 'done'], search: 'ab', filter: { done: false, name: null, hidden: 4 },
  } })
  expect(names()).toEqual(['Ab'])
})

it('treats a bound filter record as data and never evaluates its values twice', () => {
  render({ state: { query: { name: '{{other}}' }, other: 'elsewhere' } },
    { type: 'Table', props: { rows: '{{rows}}', filter: '{{query}}' } },
    { state: { rows: [{ name: '{{other}}' }, { name: 'elsewhere' }] } })
  expect(names()).toEqual(['{{other}}'])
})
