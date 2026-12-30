// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { Bookshelf } from './bookshelf.js'

it('combines filters, sort, a plan and a note in one card and resets all fields', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const root = createRoot(host)
  const click = (label: string) => {
    const button = Array.from(host.querySelectorAll('button')).find(el => el.textContent === label)
    if (!button) throw new Error('Missing button ' + label)
    act(() => button.click())
  }
  const fill = (selector: 'input' | 'textarea', value: string) => {
    const node = host.querySelector(selector)!
    act(() => {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(node), 'value')!.set!.call(node, value)
      node.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }
  try {
    act(() => root.render(<Bookshelf />))
    expect(host.querySelectorAll('tbody tr')).toHaveLength(4)
    expect(host.textContent).toContain('6 / 6 条')
    click('页数')
    click('下一页')
    const titles = () => Array.from(host.querySelectorAll('tbody tr td:first-child'), td => td.textContent)
    expect(titles()).toEqual(['沿着河流走过四季', '回到天文台'])
    click('本周计划')
    click('书目')
    expect(titles()).toEqual(['沿着河流走过四季', '回到天文台'])
    expect(host.querySelector('th[aria-sort="ascending"]')?.textContent).toBe('页数')
    click('在读')
    expect(host.querySelector('nav')).toBeNull()
    expect(host.querySelectorAll('tbody tr')).toHaveLength(4)
    click('进度')
    expect(host.querySelector('tbody td')?.textContent).toBe('回到天文台')
    fill('input', '自然')
    expect(host.textContent).toContain('2 / 4 条')
    click('本周计划')
    const save = () => act(async () => host.querySelector<HTMLButtonElement>('[data-action="submit"]')!.click())
    await save()
    expect(host.textContent).toContain('至少选择 1 项')
    act(() => host.querySelector<HTMLInputElement>('[type=checkbox]')!.click())
    click('清晨')
    fill('textarea', '读'.repeat(81))
    await save()
    expect(host.textContent).toContain('最多输入 80 个字符')
    expect(host.textContent).not.toContain('已保存的计划')
    fill('textarea', '读第三章')
    await save()
    expect(host.textContent).toContain('已保存的计划')
    expect(host.textContent).toContain('湖畔的气象站')
    expect(host.textContent).toContain('清晨 · 已选 1 本')
    click('书目')
    expect(host.querySelector('input')?.value).toBe('自然')
    expect(host.textContent).toContain('2 / 4 条')
    click('本周计划')
    expect(host.querySelector('textarea')?.value).toBe('读第三章')
    click('重置示例')
    expect(host.textContent).not.toContain('已保存的计划')
    expect(host.querySelectorAll('tbody tr')).toHaveLength(4)
    expect(host.querySelector('input')?.value).toBe('')
    expect(host.querySelector('[aria-sort]')).toBeNull()
    expect(titles()[0]).toBe('湖畔的气象站')
    click('本周计划')
    expect(host.querySelector('textarea')?.value).toBe('')
    expect(host.textContent).toContain('已选 0 本')
  } finally {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  }
})
