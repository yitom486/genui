// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { GenUiChart } from './gen-ui-chart.js'

const data = [{ name: '甲', x: 10, y: 20 }, { name: '乙', x: 13, y: 45 }, { name: '丙', x: 25, y: 30 }]
let host: HTMLDivElement
let root: ReturnType<typeof createRoot>
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  host = document.createElement('div')
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  vi.unstubAllGlobals()
})
const cursor = () => host.querySelector('[role=slider]')!
function key(key: string, ctrlKey = false) {
  act(() => { cursor().dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey, bubbles: true })) })
}

it.each(['horizontalBar', 'stackedBar', 'radar', 'scatter', 'funnel', 'waterfall', 'treemap'])(
  '%s has a single keyboard stop and keeps a tapped reading after hover', chartType => {
    act(() => root.render(<GenUiChart chartType={chartType} title="对比" data={data} unit="页" />))
    expect(host.querySelectorAll('[role=slider]')).toHaveLength(1)
    expect(cursor().getAttribute('aria-label')).toContain('对比')
    key('End')
    expect(cursor().getAttribute('aria-valuetext')).toContain('丙')
    key('ArrowLeft', true)
    expect(cursor().getAttribute('aria-valuenow')).toBe('3')
    key('ArrowLeft')
    expect(cursor().getAttribute('aria-valuetext')).toContain('乙')
    key('Escape')
    expect(cursor().getAttribute('aria-valuenow')).toBe('1')
    const target = host.querySelector('[data-chart-index="2"]')!
    act(() => { target.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
    const first = host.querySelector('[data-chart-index="0"]')!
    act(() => { first.dispatchEvent(new PointerEvent('pointerover', { pointerType: 'mouse', bubbles: true })) })
    expect(cursor().getAttribute('aria-valuenow')).toBe('1')
    act(() => { first.dispatchEvent(new PointerEvent('pointerout', { pointerType: 'mouse', bubbles: true })) })
    expect(cursor().getAttribute('aria-valuenow')).toBe('3')
  })

it('moves through a matrix in two dimensions without claiming missing measurements are zero', () => {
  act(() => root.render(<GenUiChart chartType="heatmap" data={[data[0]!, { name: '乙', x: 0, y: null }]} unit="页" />))
  key('ArrowRight')
  key('ArrowRight')
  expect(cursor().getAttribute('aria-valuenow')).toBe('2')
  key('ArrowDown')
  expect(cursor().getAttribute('aria-valuetext')).toContain('暂无数据')
  expect(host.querySelector('td[data-chart-index="3"]')?.textContent).toBe('—')
  key('ArrowLeft')
  expect(cursor().getAttribute('aria-valuetext')).toContain('0 页')
  key('ArrowUp')
  expect(cursor().getAttribute('aria-valuenow')).toBe('1')
})

it('infers distinct scatter axes and omits incomplete pairs even in the first row', () => {
  act(() => root.render(<GenUiChart chartType="scatter" data={[{ name: '缺失', x: null, y: 90 }, ...data]} />))
  expect(cursor().getAttribute('aria-valuemax')).toBe('3')
  expect(cursor().textContent).toContain('x 10')
  expect(cursor().textContent).toContain('y 20')
  act(() => root.render(<GenUiChart chartType="scatter" data={[{ x: 2, y: null }]} />))
  expect(host.textContent).toContain('暂无可绘制')
})

it('keeps the treemap keyboard control mounted for a zero-area category', () => {
  act(() => root.render(<GenUiChart chartType="treemap" data={[{ name: '空', x: 0 }, data[0]!]} />))
  expect(cursor()?.textContent).toContain('0.0%')
  key('ArrowRight')
  expect(cursor().textContent).toContain('甲')
  key('ArrowLeft')
  expect(cursor()?.textContent).toContain('空')
})

it('commits linked cartesian plots on a tap, not on touch scroll or pointer cancellation', () => {
  const change = vi.fn()
  act(() => root.render(<GenUiChart chartType="bar" data={data} onSelectionChange={change} />))
  const target = host.querySelector('rect[fill="transparent"]')!
  act(() => {
    for (const type of ['pointerdown', 'pointercancel']) {
      target.dispatchEvent(new PointerEvent(type, { pointerType: 'touch', bubbles: true }))
    }
  })
  expect(change).not.toHaveBeenCalled()
  act(() => { target.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
  expect(change).toHaveBeenCalledExactlyOnceWith('甲')
})

it('keeps the clicked point keyboard-accessible so Escape clears its selection', () => {
  const change = vi.fn()
  document.body.append(host)
  try {
    act(() => root.render(<GenUiChart chartType="radar" data={data} onSelectionChange={change} />))
    const target = host.querySelector('[data-chart-index="2"]')!
    act(() => { target.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
    expect(document.activeElement).toBe(cursor())
    key('Escape')
    expect(change.mock.calls).toEqual([['丙'], [null]])
  } finally {
    host.remove()
  }
})

it.each(['donut', 'line', 'radar'])('only consumes Escape while %s has a selection inside a dialog', chartType => {
  const close = vi.fn()
  act(() => root.render(
    <div onKeyDown={event => { if (event.key === 'Escape') close() }}>
      <GenUiChart chartType={chartType} data={data} />
    </div>,
  ))
  const control = () => host.querySelector('[role=slider], button[tabindex="0"]')!
  const press = (key: string) => act(() => {
    control().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  })
  press('Home')
  press('Escape')
  expect(close).not.toHaveBeenCalled()
  press('Escape')
  expect(close).toHaveBeenCalledTimes(1)
})
