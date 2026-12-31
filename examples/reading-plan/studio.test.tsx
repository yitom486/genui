// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { buildGenUiPrompt } from '@yitom/genui-core'
import { Studio } from './studio.js'

it('compares the raw and corrected display and keeps the prompt aligned with the preview', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const root = createRoot(host)
  function press(name: string) {
    const button = Array.from(host.querySelectorAll('button')).find(b => b.textContent === name)
    if (!button) throw new Error('Missing button ' + name)
    act(() => button.click())
  }
  try {
    act(() => root.render(<Studio />))
    expect(host.textContent).toContain('87 页')
    expect(host.querySelector('[data-gen-ui-span="2"]')).not.toBeNull()
    press('查看原始效果')
    expect(host.textContent).toContain('3 个问题')
    expect(host.querySelector('[data-gen-ui-span="2"]')).toBeNull()
    press('应用修复')
    expect(host.textContent).toContain('校验通过')
    press('紧凑行')
    press('短提示')
    expect(host.querySelector('pre')?.textContent).toBe(buildGenUiPrompt({ intent: 'dashboard', format: 'compact', detail: 'brief' }))
    expect(host.textContent).toContain('校验通过')
    press('短提示')
    press('交互表单')
    expect(host.textContent).toContain('75 页')
    act(() => host.querySelector<HTMLButtonElement>('[role=switch]')!.click())
    press('靛蓝')
    press('深色')
    expect(host.textContent).toContain('105 页')
    expect(host.querySelector('[data-gen-ui-mode=dark]')?.getAttribute('data-gen-ui-theme')).toBe('indigo')
    press('工具调用')
    press('展开提示词')
    expect(host.querySelector('pre')?.textContent).toBe(buildGenUiPrompt({ intent: 'form', channel: 'tool' }))
    press('方案对比')
    expect(host.textContent).toContain('工作日读')
    press('步骤指南')
    expect(host.textContent).toContain('摘录')
  } finally {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  }
})
