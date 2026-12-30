// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { Preview } from './preview.js'

it('syncs the schedule to the slider, then replays from the original plan', () => {
  vi.useFakeTimers()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    act(() => root.render(<Preview />))
    const slider = host.querySelector<HTMLInputElement>('input[type=range]')
    if (!slider) throw new Error('No slider')
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(slider, '35')
      slider.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(host.textContent).toContain('9 个阅读日')
    expect(host.textContent).toContain('2 周')
    expect(host.textContent).toContain('125 页')
    const replay = host.querySelector<HTMLButtonElement>('button[data-slot=button]')
    if (!replay) throw new Error('No replay button')
    act(() => replay.click())
    expect(host.textContent).not.toContain('阅读日')
    for (let i = 0; i < 5; i++) act(() => vi.advanceTimersByTime(500))
    expect(host.textContent).toContain('20 个阅读日')
    expect(host.textContent).toContain('4 周')
    expect(host.querySelector('input')?.value).toBe('15')
  } finally {
    act(() => root.unmount())
    vi.useRealTimers()
    vi.unstubAllGlobals()
  }
})

it('shows the actual streamed rows and diagnostics while keeping valid controls usable', () => {
  vi.useFakeTimers()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const root = createRoot(host)
  function click(label: string) {
    const button = Array.from(host.querySelectorAll('button')).find(b => b.textContent === label)
    if (!button) throw new Error('No button for ' + label)
    act(() => button.click())
  }
  try {
    act(() => root.render(<Preview />))
    click('查看 JSONL')
    expect(host.querySelectorAll('code')).toHaveLength(5)
    click('插入错误行')
    expect(host.textContent).toContain('第 4 行')
    expect(host.textContent).toContain('无效 JSON 行')
    expect(host.textContent).toContain('4 周')
    click('重播生成过程')
    expect(host.querySelectorAll('code')).toHaveLength(0)
    expect(host.textContent).not.toContain('无效 JSON 行')
    for (let i = 0; i < 4; i++) act(() => vi.advanceTimersByTime(500))
    expect(host.querySelectorAll('code')).toHaveLength(4)
    expect(host.textContent).toContain('无效 JSON 行')
    for (let i = 0; i < 2; i++) act(() => vi.advanceTimersByTime(500))
    const toggle = host.querySelector<HTMLButtonElement>('[role="switch"]')
    if (!toggle) throw new Error('No weekend switch')
    act(() => toggle.click())
    expect(host.textContent).toContain('3 周')
    click('移除错误行')
    expect(host.textContent).not.toContain('无效 JSON 行')
    expect(host.textContent).toContain('3 周')
    expect(host.querySelectorAll('code')).toHaveLength(5)
  } finally {
    act(() => root.unmount())
    vi.useRealTimers()
    vi.unstubAllGlobals()
  }
})
