// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { GenUI } from '../source.js'
import { GenUiChart } from './gen-ui-chart.js'

const months = Array.from({ length: 12 }, (_, i) => ({ month: '2026年' + (i + 1) + '月', pages: (i + 1) * 10 }))

it('keeps both ends readable on a narrow axis and puts the goal outside the plot', () => {
  const host = document.createElement('div')
  host.innerHTML = renderToStaticMarkup(<GenUiChart data={months} threshold={50} thresholdLabel="本月目标" />)
  const labels = Array.from(host.querySelectorAll('svg text'), el => el.textContent).filter(t => t?.endsWith('月'))
  expect(labels[0]).toBe('1月')
  expect(labels.at(-1)).toBe('12月')
  expect(labels.length).toBeLessThan(12)
  expect(host.textContent).toContain('本月目标')
  expect(host.querySelector('svg text')?.textContent).not.toContain('本月目标')
  expect(host.querySelector('[data-testid="gen-ui-chart-threshold"]')?.textContent).toContain('本月目标')
  expect(host.querySelector('[data-testid="gen-ui-chart-threshold"] text')).toBeNull()
  expect(host.querySelector('[data-testid="gen-ui-chart-threshold"] line')).toBeTruthy()
})

it('resizes without changing the chart height, ignores hidden widths and disconnects', () => {
  let resize!: (width: number) => void
  const disconnect = vi.fn()
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: ResizeObserverCallback) {
      resize = width => callback([{ contentRect: { width } } as ResizeObserverEntry], this as unknown as ResizeObserver)
    }
    observe() {}
    disconnect = disconnect
  })
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    act(() => root.render(<GenUiChart data={months} height={175} />))
    const svg = host.querySelector('svg')!
    act(() => resize(270))
    expect(svg.getAttribute('viewBox')).toBe('0 0 270 175')
    const count = svg.querySelectorAll('text').length
    act(() => resize(0))
    expect(svg.getAttribute('viewBox')).toBe('0 0 270 175')
    act(() => resize(860))
    expect(svg.querySelectorAll('text').length).toBeGreaterThan(count)
  } finally {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  }
  expect(disconnect).toHaveBeenCalled()
})

it('exposes a persistent readout for keyboard and pointer selection and clamps it after replacement', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    const render = (n: number) => act(() => root.render(<GenUiChart title="阅读" data={months.slice(0, n)} unit="页" />))
    render(12)
    const svg = host.querySelector('svg')!
    const press = (key: string) => act(() => { svg.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })) })
    expect(svg.getAttribute('role')).toBe('slider')
    expect(svg.getAttribute('aria-valuetext')).toContain('2026年12月')
    expect(host.textContent).toContain('120 页')
    press('Home')
    expect(svg.getAttribute('aria-valuenow')).toBe('1')
    press('ArrowRight')
    expect(svg.getAttribute('aria-valuetext')).toContain('20 页')
    const hit = svg.querySelectorAll('rect[fill="transparent"]')[6]!
    act(() => { hit.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true })) })
    expect(svg.getAttribute('aria-valuenow')).toBe('7')
    const first = svg.querySelector('rect[fill="transparent"]')!
    act(() => { first.dispatchEvent(new PointerEvent('pointerover', { pointerType: 'mouse', bubbles: true })) })
    expect(svg.getAttribute('aria-valuenow')).toBe('1')
    act(() => { svg.dispatchEvent(new PointerEvent('pointerout', { pointerType: 'mouse', bubbles: true })) })
    expect(svg.getAttribute('aria-valuenow')).toBe('7')
    press('Escape')
    expect(svg.getAttribute('aria-valuenow')).toBe('12')
    press('End')
    press('ArrowLeft')
    expect(svg.getAttribute('aria-valuenow')).toBe('11')
    render(2)
    expect(svg.getAttribute('aria-valuenow')).toBe('2')
    expect(host.textContent).toContain('20 页')
  } finally {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  }
})

it('leaves gaps for missing measurements, fills to zero, and keeps precise small ticks', () => {
  const host = document.createElement('div')
  const data = [-0.002, 0, null, ' ', 'oops', 0.001, 0.002].map((v, i) => ({ label: String(i), v }))
  host.innerHTML = renderToStaticMarkup(<GenUiChart chartType="area" data={data} />)
  const curves = host.querySelectorAll('path[fill="none"]')
  expect(curves).toHaveLength(2)
  const zero = host.querySelector('line[data-zero]')?.getAttribute('y1')
  expect(zero).toBeTruthy()
  expect(host.querySelectorAll('path[fill^="url"]')).toHaveLength(2)
  for (const path of host.querySelectorAll('path[fill^="url"]')) expect(path.getAttribute('d')).toContain(',' + zero + ' Z')
  expect(host.textContent).toContain('0.001')
  expect(host.innerHTML).not.toMatch(/NaN|Infinity/)
})

it('shows a zero total and percentages on an empty donut', () => {
  const html = renderToStaticMarkup(<GenUiChart chartType="donut" data={[{ name: 'A', v: 0 }]} />)
  expect(html).toContain('>0</text>')
  expect(html).toContain('0.0%')
  expect(html).not.toContain('NaN')
})

it('fits dense bar groups into their slots and skips missing values without hiding zero', () => {
  const host = document.createElement('div')
  const data = Array.from({ length: 40 }, (_, i) => ({ label: 'group ' + i, a: i, b: -i, c: i, d: i, e: i ? i : null }))
  host.innerHTML = renderToStaticMarkup(<GenUiChart chartType="bar" data={data} />)
  const bars = host.querySelectorAll('svg rect:not([fill="transparent"])')
  expect(bars).toHaveLength(199)
  expect(bars[0]?.getAttribute('height')).toBe('0')
  let right = 0
  // SVG nodes are grouped by series, so compare their rendered x positions.
  const ordered = Array.from(bars).sort((a, b) => Number(a.getAttribute('x')) - Number(b.getAttribute('x')))
  for (const bar of ordered) {
    const left = Number(bar.getAttribute('x'))
    expect(left).toBeGreaterThanOrEqual(right)
    right = left + Number(bar.getAttribute('width'))
  }
  expect(right).toBeLessThan(360)
})

it('infers a series introduced after the first row and shows an isolated point', () => {
  const data = [{ label: 'A' }, { label: 'B', amount: '1,234' }, { label: 'C' }]
  const html = renderToStaticMarkup(<GenUiChart chartType="line" data={data} />)
  expect(html).toContain('<circle')
  expect(html).toContain('amount 暂无数据')
})

it('uses bound arrays as literal data, with a live inline series and explicit yKey', () => {
  const source = [
    { state: { secret: 'hidden', records: [null, [], { month: '{{secret}}', cost: 99, sales: 37 }], qty: 5 } },
    { type: 'Chart', props: { xKey: 'month', yKey: 'sales', data: '{{records}}' } },
    { type: 'Chart', props: { xKey: 'month', data: [{ month: 'May', sales: '{{qty * 2}}' }] } },
  ].map(item => JSON.stringify(item)).join('\n')
  const host = document.createElement('div')
  host.innerHTML = renderToStaticMarkup(<GenUI bare source={source} />)
  const readings = Array.from(host.querySelectorAll('[role=slider]'), svg => svg.getAttribute('aria-valuetext'))
  expect(readings).toEqual(['{{secret}}，sales 37', 'May，sales 10'])
})

it('supports keyboard, click and escape on a donut without losing precision or pinning a stale slice', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const render = (values: string[]) => act(() => root.render(
    <GenUiChart chartType="donut" unit="克" data={values.map(name => ({ name, n: name === 'A' ? 0.001 : 0.003 }))} />,
  ))
  const buttons = () => Array.from(host.querySelectorAll<HTMLButtonElement>('button'))
  const first = () => host.querySelector('svg text')?.textContent
  const key = (target: Element, key: string) => act(() => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  })
  try {
    render(['A', 'B'])
    expect(first()).toBe('0.004')
    expect(buttons()[0]?.textContent).toContain('0.001 克')
    act(() => buttons()[0]!.click())
    expect(first()).toBe('25.0%')
    key(buttons()[0]!, 'ArrowDown')
    expect(document.activeElement === buttons()[1]).toBe(true)
    expect(first()).toBe('75.0%')
    render(['B', 'A'])
    expect(buttons()[0]?.getAttribute('aria-pressed')).toBe('true')
    key(buttons()[0]!, 'Escape')
    expect(first()).toBe('0.004')
    act(() => { host.querySelector('path')!.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
    expect(first()).toBe('75.0%')
    render(['A'])
    expect(first()).toBe('0.001')
    expect(host.querySelector('[aria-pressed=true]')).toBeNull()
  } finally {
    act(() => root.unmount())
    host.remove()
    vi.unstubAllGlobals()
  }
})

it('keeps finite pie geometry when valid numbers exceed the range of their sum', () => {
  const data = [{ name: 'A', value: 1e308 }, { name: 'B', value: 1e308 }]
  const html = renderToStaticMarkup(<GenUiChart chartType="donut" data={data} />)
  expect(html).toContain('50.0%')
  expect(html).not.toMatch(/NaN|Infinity/)
})

it('allows chart navigation shortcuts to pass through to the host', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    act(() => root.render(<GenUiChart data={months} />))
    const svg = host.querySelector('svg')!
    const event = new KeyboardEvent('keydown', { key: 'Home', ctrlKey: true, bubbles: true, cancelable: true })
    act(() => { svg.dispatchEvent(event) })
    expect(event.defaultPrevented).toBe(false)
    expect(svg.getAttribute('aria-valuenow')).toBe('12')
  } finally {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  }
})

it.each([['line', 40], ['donut', 40], ['horizontalBar', 16], ['radar', 12], ['heatmap', 12],
  ['funnel', 10], ['waterfall', 14], ['treemap', 20]] as const)('explains the displayed subset of a long %s chart', (kind, limit) => {
  const data = Array.from({ length: 45 }, (_, i) => ({ name: 'Item ' + i, value: i + 1 }))
  const render = (count: number) => renderToStaticMarkup(<GenUiChart data={data.slice(0, count)} chartType={kind} />)
  expect(render(limit)).not.toContain('仅显示')
  expect(render(45)).toContain('仅显示前 ' + limit + ' 条，共 45 条')
})

it('rejects malformed numeric separators instead of merging digits', () => {
  const html = renderToStaticMarkup(<GenUiChart data={[{name:'A', n:1}, {name:'B', n:'1,2%3'}]} />)
  expect(html).toContain('n 暂无数据')
})

it('uses compactHeight only on narrow plots and keeps the selected reading on resize', () => {
  let resize!: (width: number) => void
  vi.stubGlobal('ResizeObserver', class {
    constructor(cb: ResizeObserverCallback) {
      resize = width => cb([{ contentRect: { width } } as ResizeObserverEntry], this as unknown as ResizeObserver)
    }
    observe() {}
    disconnect() {}
  })
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    const source = JSON.stringify({ type: 'Chart', props: { chartType: 'area', data: months, height: 280, compactHeight: 175 } })
    act(() => root.render(<GenUI bare source={source} />))
    const svg = host.querySelector('svg')!
    act(() => resize(325))
    expect(svg.getAttribute('height')).toBe('175')
    act(() => { svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true })) })
    act(() => resize(600))
    expect(svg.getAttribute('height')).toBe('280')
    expect(svg.getAttribute('aria-valuenow')).toBe('1')
  } finally {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  }
})
