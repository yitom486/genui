// @vitest-environment happy-dom
import { act, StrictMode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { GenUI } from '../source.js'

let host: HTMLDivElement
let root: Root
const submit = vi.fn()
const send = { type: 'Button', props: { action: 'submit', label: '保存' } }
const reset = { type: 'Button', props: { action: 'reset', label: '清空' } }
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  submit.mockClear()
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
})
function render(...fields: unknown[]) {
  const source = [...fields, send, reset].map(field => JSON.stringify(field)).join('\n')
  act(() => root.render(<StrictMode><GenUI source={source} onSubmit={submit} bare /></StrictMode>))
}
async function click(selector = '[data-action=submit]') {
  await act(async () => host.querySelector<HTMLElement>(selector)!.click())
}
function write(value: string) {
  const input = host.querySelector('textarea, input')!
  act(() => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

it.each([true, false])('checks visible text fields on submit and keeps hints intact (multiline %s)', async multiline => {
  render({ type: 'Input', props: { id: 'note', label: '笔记', description: '仅本地', required: true,
    minLength: 2, maxLength: 3, multiline } })
  const field = host.querySelector('input, textarea')!
  expect(host.querySelector('[role=alert]')).toBeNull()
  write('  ')
  await click()
  expect(submit).not.toHaveBeenCalled()
  expect(document.activeElement === field).toBe(true)
  expect(field.getAttribute('aria-invalid')).toBe('true')
  expect(field.getAttribute('aria-required')).toBe('true')
  const described = field.getAttribute('aria-describedby')!.split(' ').map(id => document.getElementById(id)?.textContent)
  expect(described).toEqual(['仅本地', '请填写笔记'])
  write('🌲')
  expect(host.textContent).toContain('至少输入 2 个字符')
  write('书评好长')
  expect(host.textContent).toContain('最多输入 3 个字符')
  await click()
  expect(submit).not.toHaveBeenCalled()
  write('读书🌲')
  expect(host.querySelector('[role=alert]')).toBeNull()
  await click()
  expect(submit).toHaveBeenCalledOnce()
  expect(submit.mock.calls[0]![0].state.note).toBe('读书🌲')
})

it('skips inactive panels and hidden fields and clears feedback on reset', async () => {
  render(
    { type: 'Switch', props: { id: 'show' } },
    { type: 'Input', visibleWhen: 'show', props: { id: 'detail', required: true } },
    { type: 'Tabs', props: { tabs: ['书目', '计划'] }, children: [
      { type: 'Input', props: { id: 'optional', minLength: 2 } },
      { type: 'Input', props: { id: 'other', required: true } },
    ] },
  )
  await click()
  expect(submit).toHaveBeenCalledOnce()
  await click('[role=switch]')
  await click()
  expect(submit).toHaveBeenCalledOnce()
  expect(host.querySelector('[aria-invalid=true]')).toBeTruthy()
  await click('[data-action=reset]')
  expect(host.querySelector('[role=alert]')).toBeNull()
  await click('[role=switch]')
  expect(host.querySelector('[aria-invalid=true]')).toBeNull()
})

it.each(['Select', 'Checklist'])('counts distinct, currently available %s choices and focuses the first control', async type => {
  const choices = ['a','b','c'].map(value => ({ id: value, value, label: value }))
  render({ state: { picks: ['removed', 'a', 'a'] } },
    { type, props: { id: 'picks', options: choices, items: choices, multi: true, minSelected: 2, maxSelected: 2 } })
  const fields = host.querySelectorAll<HTMLElement>('[type=checkbox], [aria-pressed]')
  await click()
  expect(submit).not.toHaveBeenCalled()
  expect(host.textContent).toContain('至少选择 2 项')
  expect(document.activeElement === fields[0]).toBe(true)
  act(() => { fields[1]!.click(); fields[2]!.click() })
  expect(host.textContent).toContain('最多选择 2 项')
  act(() => fields[2]!.click())
  await click()
  expect(submit).toHaveBeenCalledOnce()
})

it('requires a single choice and removes unmounted errors when the source changes', async () => {
  render({ type: 'Select', props: { id: 'slot', required: true, options: ['早', '晚'] } })
  await click()
  expect(submit).not.toHaveBeenCalled()
  expect(host.querySelector('[role=radiogroup]')?.getAttribute('aria-invalid')).toBe('true')
  render({ type: 'Input', props: { id: 'x' } })
  await click()
  expect(submit).toHaveBeenCalledOnce()
})
