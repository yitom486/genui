// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { Report, reportLines } from './report.js'

it('switches the built-in chart locally and restores the default report on replay', () => {
  vi.useFakeTimers()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const root = createRoot(host)
  const chart = () => host.querySelector('[data-chart-type]')?.getAttribute('data-chart-type')
  const click = (label: string) => {
    const button = Array.from(host.querySelectorAll('button')).find(b => b.textContent === label)
    if (!button) throw new Error(label)
    act(() => button.click())
  }
  try {
    act(() => root.render(<Report />))
    expect(host.textContent).toContain('6,480 页')
    expect(chart()).toBe('area')
    expect(host.querySelectorAll('[data-testid=gen-ui-metric] svg[role=img]')).toHaveLength(2)
    expect(host.querySelector('[data-gen-ui-span="2"]')?.textContent).toContain('每月阅读量')
    click('折线图')
    expect(chart()).toBe('line')
    click('热力图')
    expect(chart()).toBe('heatmap')
    click('雷达图')
    expect(chart()).toBe('radar')
    click('柱状图')
    expect(chart()).toBe('bar')
    const donut = host.querySelector('[data-chart-type="donut"]')!
    expect(donut.querySelector('svg text')?.textContent).toBe('6480')
    const rows = () => host.querySelectorAll('[data-testid=gen-ui-table] tbody tr')
    expect(rows()).toHaveLength(4)
    act(() => donut.querySelector('button')!.click())
    expect(rows()).toHaveLength(3)
    expect(host.textContent).toContain('第一季度阅读明细')
    expect(donut.querySelector('svg text')?.textContent).toBe('17.0%')
    click('季度汇总')
    expect(rows()).toHaveLength(1)
    expect(rows()[0]?.textContent).toContain('1100')
    click('月度明细')
    expect(rows()).toHaveLength(3)
    click('去年')
    expect(donut.querySelector('svg text')?.textContent).toBe('16.8%')
    expect(rows()).toHaveLength(3)
    act(() => { donut.querySelector('button')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
    expect(rows()).toHaveLength(4)
    expect(host.textContent).toContain('全年阅读明细')
    click('下一页')
    click('季度汇总')
    expect(rows()[0]?.textContent).toContain('第一季度')
    click('月度明细')
    expect(rows()[0]?.textContent).toContain('5月')
    click('深色')
    expect(host.querySelector('.report.dark')).toBeTruthy()
    click('重播生成过程')
    expect(chart()).toBeUndefined()
    for (let i = 1; i < reportLines.length; i++) {
      act(() => vi.advanceTimersByTime(500))
      expect(host.querySelector('[inert]')).toBeTruthy()
      expect(host.querySelector('[class*="starting:opacity-0"]')).toBeTruthy()
    }
    act(() => vi.advanceTimersByTime(500))
    expect(host.querySelector('[inert]')).toBeNull()
    expect(host.querySelector('[class*="starting:opacity-0"]')).toBeNull()
    expect(chart()).toBe('area')
  } finally {
    act(() => root.unmount())
    vi.unstubAllGlobals()
    vi.useRealTimers()
  }
})
