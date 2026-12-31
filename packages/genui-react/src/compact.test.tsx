// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { GenUI } from './source.js'

it('switches tuple support per card and recomputes bound values without losing the preview', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const root = createRoot(host)
  const source = '["Switch",{"id":"weekend","label":"周末","defaultValue":false}]\n' +
    '["Metric",{"label":"每周","value":"{{weekend ? 105 : 75}} 页"}]'
  try {
    act(() => root.render(<GenUI bare source={source} />))
    expect(host.textContent).not.toContain('75 页')
    act(() => root.render(<GenUI bare format="compact" streaming source={source + '\n'} />))
    expect(host.textContent).toContain('75 页')
    expect(host.querySelector('[inert]')).not.toBeNull()
    act(() => root.render(<GenUI bare format="compact" source={source} />))
    act(() => host.querySelector<HTMLButtonElement>('[role=switch]')!.click())
    expect(host.textContent).toContain('105 页')
    act(() => root.render(<GenUI bare source={source} />))
    expect(host.querySelector('[role=switch]')).toBeNull()
  } finally {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  }
})

it('applies patches after opt-in compact display recovery, leaving actions inert', () => {
  const broken = '["Metric",{"label":"总量","value":39}'
  const html = renderToStaticMarkup(<GenUI bare format="compact" autoRepair source={broken} />)
  expect(html).toContain('>39<')
  expect(renderToStaticMarkup(<GenUI bare autoRepair source={broken} />)).not.toContain('>39<')
  const widget = '["Button",{"label":"查询","action":"callTool","toolName":"lookup"}'
  expect(renderToStaticMarkup(<GenUI bare autoRepair format="compact" source={widget} />)).not.toContain('查询')
  const mixed = '["Text",{"content":"明细"}]\n{"type":"Metric","props":{"value":39}'
  const updated = renderToStaticMarkup(<GenUI bare autoRepair cardId="t" source={mixed} format="compact" patches={[{
    schemaVersion: 1, kind: 'gen-ui-patch', targetId: 't',
    patch: { upsertElements: { el_2: { type: 'Metric', props: { value: 47 } } } },
  }]} />)
  expect(updated).toContain('明细')
  expect(updated).toContain('>47<')
})
