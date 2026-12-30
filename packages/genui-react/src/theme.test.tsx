// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { genUiExample } from '@yitom/genui-core'
import { GenUI, GenUiTheme } from './index.js'

it('scopes colors to each subtree, provides chart colors and does not alter an unthemed card', () => {
  const markup = renderToStaticMarkup(<>
    <GenUiTheme palette="forest"><span>浅色</span></GenUiTheme>
    <GenUiTheme mode="dark" palette="indigo"><span>深色</span></GenUiTheme>
    <GenUI bare source={genUiExample({ intent: 'form' })} />
  </>)
  expect(markup).toContain('data-gen-ui-theme="forest"')
  expect(markup).toContain('color-scheme:dark')
  expect(markup.match(/--color-primary:/g)).toHaveLength(2)
  expect(markup.match(/--chart-5:/g)).toHaveLength(2)
  expect(markup).not.toContain('<style')
})

it('switches themes without resetting interaction or modifying document styles', () => {
  const initial = document.documentElement.style.cssText
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const root = createRoot(host)
  function render(dark: boolean) {
    act(() => root.render(<GenUiTheme palette={dark ? 'amber' : 'forest'} mode={dark ? 'dark' : 'light'}>
      <GenUI bare source={genUiExample({ intent: 'form' })} />
    </GenUiTheme>))
  }
  try {
    render(false)
    const style = () => (host.firstElementChild as HTMLElement).style
    const first = style().getPropertyValue('--primary')
    expect(first).toBeTruthy()
    expect(first).toBe(style().getPropertyValue('--color-primary'))
    const button = host.querySelector<HTMLButtonElement>('[role=switch]')!
    expect(host.textContent).toContain('75 页')
    act(() => button.click())
    render(true)
    expect(host.querySelector('[role=switch]')).toBe(button)
    expect(host.textContent).toContain('105 页')
    expect(style().getPropertyValue('--primary')).not.toBe(first)
    expect(document.documentElement.style.cssText).toBe(initial)
  } finally {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  }
})
