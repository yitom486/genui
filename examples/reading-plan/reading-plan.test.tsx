// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { createGenUiStreamParser } from '@yitom/genui-core'
import { readingLibrary, readingSource } from './library.js'
import { ReadingPlan } from './reading-plan.js'

it('previews a reading plan, then updates the typed metric on a local interaction', () => {
  const parser = createGenUiStreamParser()
  const result = parser.finish(readingSource)
  if (!result.spec) throw new Error('Invalid reading plan')
  expect(readingLibrary.validate(result.spec)).toEqual([])
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    act(() => root.render(<ReadingPlan streaming />))
    expect(host.querySelector('[inert]')).not.toBeNull()
    expect(host.textContent).not.toContain('预计读完')
    act(() => root.render(<ReadingPlan />))
    expect(host.textContent).toContain('4 周')
    const weekends = host.querySelector<HTMLButtonElement>('[role="switch"]')
    if (!weekends) throw new Error('Missing weekend switch')
    act(() => weekends.click())
    expect(host.textContent).toContain('每周 105 页')
    expect(host.textContent).toContain('3 周')
    const slider = host.querySelector('input[type=range]')
    expect(slider?.getAttribute('aria-label')).toBe('每天阅读')
    expect(slider?.getAttribute('aria-valuetext')).toBe('15 页')
  } finally {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  }
})
